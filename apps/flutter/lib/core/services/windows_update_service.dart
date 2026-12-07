import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../database/app_database.dart';

const retivoxReleaseRepository = String.fromEnvironment(
  'RETIVOX_PUBLIC_RELEASE_REPOSITORY',
  defaultValue: 'SallifanNyagaka/retivox-releases',
);
const retivoxCurrentVersion = String.fromEnvironment(
  'RETIVOX_APP_VERSION',
  defaultValue: '0.1.0',
);

class WindowsUpdateRelease {
  const WindowsUpdateRelease({
    required this.version,
    required this.title,
    required this.releaseUrl,
    required this.installerUrl,
    required this.installerName,
    required this.releaseNotes,
    this.checksumUrl,
  });

  final String version;
  final String title;
  final Uri releaseUrl;
  final Uri installerUrl;
  final String installerName;
  final String releaseNotes;
  final Uri? checksumUrl;

  Map<String, Object?> toJson() => {
    'version': version,
    'title': title,
    'releaseUrl': releaseUrl.toString(),
    'installerUrl': installerUrl.toString(),
    'installerName': installerName,
    'releaseNotes': releaseNotes,
    'checksumUrl': checksumUrl?.toString(),
  };

  static WindowsUpdateRelease? fromJson(Object? input) {
    if (input is! Map) return null;
    final version = input['version']?.toString() ?? '';
    final parsedVersion = SemVersion.tryParse(version);
    final title = input['title']?.toString() ?? '';
    final installerName = input['installerName']?.toString() ?? '';
    final releaseUrl = Uri.tryParse(input['releaseUrl']?.toString() ?? '');
    final installerUrl = Uri.tryParse(input['installerUrl']?.toString() ?? '');
    final checksumUrl = Uri.tryParse(input['checksumUrl']?.toString() ?? '');
    if (parsedVersion == null ||
        parsedVersion.prerelease != null ||
        releaseUrl == null ||
        !_isReleasePageUrl(releaseUrl, version) ||
        installerUrl == null ||
        !_isReleaseAssetUrl(installerUrl, version) ||
        !_isInstallerNameForVersion(installerName, parsedVersion)) {
      return null;
    }
    return WindowsUpdateRelease(
      version: version,
      title: _truncate(title.isEmpty ? version : title, 160),
      releaseUrl: releaseUrl,
      installerUrl: installerUrl,
      installerName: installerName,
      releaseNotes: _truncate(input['releaseNotes']?.toString() ?? '', 12000),
      checksumUrl:
          checksumUrl != null && _isReleaseAssetUrl(checksumUrl, version)
          ? checksumUrl
          : null,
    );
  }
}

class WindowsUpdateService {
  WindowsUpdateService({
    required this._database,
    http.Client? client,
    DateTime Function()? clock,
  }) : _client = client ?? http.Client(),
       _clock = clock ?? DateTime.now;

  final AppDatabase _database;
  final http.Client _client;
  final DateTime Function() _clock;

  void dispose() => _client.close();

  Future<WindowsUpdateRelease?> check({bool force = false}) async {
    if (!Platform.isWindows) return null;
    final now = _clock();
    try {
      final checkedText = await _database.readPreference(
        'windows_update_checked_at',
      );
      final cachedText = await _database.readPreference(
        'windows_update_latest_release',
      );
      final checked = DateTime.tryParse(checkedText ?? '');
      if (!force &&
          checked != null &&
          !checked.isAfter(now) &&
          now.difference(checked) < const Duration(hours: 24)) {
        return await _eligible(_decode(cachedText));
      }

      if (_repositoryParts(retivoxReleaseRepository) == null) return null;
      final uri = Uri.https(
        'api.github.com',
        '/repos/$retivoxReleaseRepository/releases',
        const {'per_page': '20'},
      );
      final response = await _client
          .get(
            uri,
            headers: const {
              'Accept': 'application/vnd.github+json',
              'User-Agent': 'Retivox-Windows-Update-Check',
            },
          )
          .timeout(const Duration(seconds: 12));
      if (response.statusCode != 200) {
        return await _eligible(_decode(cachedText));
      }
      final decoded = jsonDecode(response.body);
      if (decoded is! List) {
        return await _eligible(_decode(cachedText));
      }
      final releases =
          decoded
              .map(_parseGitHubRelease)
              .whereType<WindowsUpdateRelease>()
              .toList()
            ..sort(
              (left, right) =>
                  SemVersion.parse(right.version)
                      .compareTo(SemVersion.parse(left.version)),
            );
      final latest = releases.firstOrNull;
      await _database.writePreference(
        'windows_update_checked_at',
        now.toUtc().toIso8601String(),
      );
      await _database.writePreference(
        'windows_update_latest_release',
        jsonEncode(latest?.toJson() ?? const <String, Object?>{}),
      );
      return await _eligible(latest);
    } catch (_) {
      try {
        final cached = await _database.readPreference(
          'windows_update_latest_release',
        );
        return await _eligible(_decode(cached));
      } catch (_) {
        return null;
      }
    }
  }

  Future<void> dismiss(String version) =>
      _database.writePreference('windows_update_dismissed_version', version);

  Future<WindowsUpdateRelease?> _eligible(WindowsUpdateRelease? release) async {
    if (release == null) return null;
    final latest = SemVersion.tryParse(release.version);
    final installed = SemVersion.tryParse(retivoxCurrentVersion);
    if (latest == null ||
        installed == null ||
        latest.compareTo(installed) <= 0) {
      return null;
    }
    final dismissed = await _database.readPreference(
      'windows_update_dismissed_version',
    );
    return dismissed == release.version ? null : release;
  }

  WindowsUpdateRelease? _decode(String? value) {
    if (value == null || value.isEmpty) return null;
    try {
      return WindowsUpdateRelease.fromJson(jsonDecode(value));
    } catch (_) {
      return null;
    }
  }

  static WindowsUpdateRelease? _parseGitHubRelease(Object? raw) {
    if (raw is! Map || raw['draft'] == true || raw['prerelease'] == true) {
      return null;
    }
    final version = raw['tag_name']?.toString() ?? '';
    final parsedVersion = SemVersion.tryParse(version);
    if (parsedVersion == null || parsedVersion.prerelease != null) return null;
    if (_repositoryParts(retivoxReleaseRepository) == null) return null;
    final releaseUrl = Uri.tryParse(raw['html_url']?.toString() ?? '');
    if (releaseUrl == null || !_isReleasePageUrl(releaseUrl, version)) {
      return null;
    }
    final assets = raw['assets'];
    if (assets is! List) return null;
    Map? installer;
    Map? checksum;
    for (final asset in assets.whereType<Map>()) {
      final name = asset['name']?.toString() ?? '';
      final url = Uri.tryParse(asset['browser_download_url']?.toString() ?? '');
      if (url == null || !_isReleaseAssetUrl(url, version)) continue;
      if (_isInstallerNameForVersion(name, parsedVersion)) {
        installer ??= {'name': name, 'url': url};
      }
      if (name.toLowerCase().contains('sha256')) checksum ??= {'url': url};
    }
    if (installer == null) return null;
    final notes = raw['body']?.toString() ?? '';
    final title = raw['name']?.toString().trim();
    return WindowsUpdateRelease(
      version: version,
      title: title == null || title.isEmpty ? version : _truncate(title, 160),
      releaseUrl: releaseUrl,
      installerUrl: installer['url'] as Uri,
      installerName: installer['name'] as String,
      releaseNotes: _truncate(notes, 12000),
      checksumUrl: checksum?['url'] as Uri?,
    );
  }
}

List<String>? _repositoryParts(String repository) {
  final parts = repository.split('/');
  if (parts.length != 2 ||
      parts.any((part) => !RegExp(r'^[A-Za-z0-9_.-]+$').hasMatch(part))) {
    return null;
  }
  return parts;
}

bool _isReleasePageUrl(Uri uri, String version) {
  final repository = _repositoryParts(retivoxReleaseRepository);
  return repository != null &&
      uri.scheme == 'https' &&
      uri.host == 'github.com' &&
      uri.userInfo.isEmpty &&
      uri.path == '/${repository[0]}/${repository[1]}/releases/tag/$version';
}

bool _isReleaseAssetUrl(Uri uri, String version) {
  final repository = _repositoryParts(retivoxReleaseRepository);
  final segments = uri.pathSegments;
  return repository != null &&
      uri.scheme == 'https' &&
      uri.host == 'github.com' &&
      uri.userInfo.isEmpty &&
      segments.length == 6 &&
      segments[0] == repository[0] &&
      segments[1] == repository[1] &&
      segments[2] == 'releases' &&
      segments[3] == 'download' &&
      segments[4] == version;
}

bool _isInstallerNameForVersion(String name, SemVersion version) {
  final match = RegExp(
    r'^retivox-windows-x64-(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-setup\.(exe|msi)$',
    caseSensitive: false,
  ).firstMatch(name);
  return match != null &&
      int.tryParse(match.group(1)!) == version.major &&
      int.tryParse(match.group(2)!) == version.minor &&
      int.tryParse(match.group(3)!) == version.patch;
}

String _truncate(String value, int limit) =>
    value.substring(0, value.length > limit ? limit : value.length);

class SemVersion implements Comparable<SemVersion> {
  const SemVersion(this.major, this.minor, this.patch, this.prerelease);

  final int major;
  final int minor;
  final int patch;
  final String? prerelease;

  static final _pattern = RegExp(
    r'^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$',
  );

  static SemVersion? tryParse(String value) {
    final match = _pattern.firstMatch(value.trim());
    if (match == null) return null;
    return SemVersion(
      int.parse(match.group(1)!),
      int.parse(match.group(2)!),
      int.parse(match.group(3)!),
      match.group(4),
    );
  }

  static SemVersion parse(String value) => tryParse(value)!;

  @override
  int compareTo(SemVersion other) {
    final core = major.compareTo(other.major);
    if (core != 0) return core;
    final minorOrder = minor.compareTo(other.minor);
    if (minorOrder != 0) return minorOrder;
    final patchOrder = patch.compareTo(other.patch);
    if (patchOrder != 0) return patchOrder;
    if (prerelease == null && other.prerelease == null) return 0;
    if (prerelease == null) return 1;
    if (other.prerelease == null) return -1;
    final left = prerelease!.split('.');
    final right = other.prerelease!.split('.');
    for (var index = 0; index < left.length && index < right.length; index++) {
      final a = left[index];
      final b = right[index];
      final ai = int.tryParse(a);
      final bi = int.tryParse(b);
      final part = ai != null && bi != null
          ? ai.compareTo(bi)
          : ai != null
          ? -1
          : bi != null
          ? 1
          : a.compareTo(b);
      if (part != 0) return part;
    }
    return left.length.compareTo(right.length);
  }
}
