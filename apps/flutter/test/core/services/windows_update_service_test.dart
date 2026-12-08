import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:retivox_client/core/database/app_database.dart';
import 'package:retivox_client/core/services/windows_update_service.dart';

void main() {
  late AppDatabase database;

  setUp(() async {
    database = AppDatabase(executor: NativeDatabase.memory());
    await database.customSelect('SELECT 1').getSingle();
  });

  tearDown(() async {
    await database.close();
  });

  test(
    'semantic version comparison uses numeric components and prereleases',
    () {
      expect(
        SemVersion.parse('v1.10.0').compareTo(SemVersion.parse('1.9.9')),
        isPositive,
      );
      expect(
        SemVersion.parse('1.2.0').compareTo(SemVersion.parse('1.2.0-rc.1')),
        isPositive,
      );
      expect(
        SemVersion.parse('1.2.0-rc.2')
            .compareTo(SemVersion.parse('1.2.0-rc.10')),
        isNegative,
      );
    },
  );

  test('cached release accepts only the configured stable x64 installer', () {
    final release = WindowsUpdateRelease.fromJson({
      'version': 'v0.1.1',
      'title': 'Retivox 0.1.1',
      'releaseUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/tag/v0.1.1',
      'installerUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/download/v0.1.1/retivox-windows-x64-0.1.1-setup.exe',
      'installerName': 'retivox-windows-x64-0.1.1-setup.exe',
      'releaseNotes': 'Stable release',
    });
    expect(release, isNotNull);
    expect(release!.version, 'v0.1.1');

    expect(
      WindowsUpdateRelease.fromJson({
        'version': 'v0.1.2-rc.1',
        'releaseUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/tag/v0.1.2-rc.1',
        'installerUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/download/v0.1.2-rc.1/retivox-windows-x64-0.1.2-setup.exe',
        'installerName': 'retivox-windows-x64-0.1.2-setup.exe',
      }),
      isNull,
    );

    expect(
      WindowsUpdateRelease.fromJson({
        'version': 'v0.1.1',
        'releaseUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/tag/v0.1.1',
        'installerUrl':
            'https://example.test/retivox-windows-x64-0.1.1-setup.exe',
        'installerName': 'retivox-windows-x64-0.1.1-setup.exe',
      }),
      isNull,
    );

    expect(
      WindowsUpdateRelease.fromJson({
        'version': 'not-a-version',
        'releaseUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/tag/v0.1.1',
        'installerUrl': 'https://github.com/SallifanNyagaka/retivox-releases/releases/download/v0.1.1/retivox-windows-x64-0.1.1-setup.exe',
        'installerName': 'retivox-windows-x64-0.1.1-setup.exe',
      }),
      isNull,
    );
  });

  test(
    'update service detects v0.1.3 from installed v0.1.2 using stable metadata',
    () async {
      final response = [
        _release('v0.1.3-rc.1', prerelease: true),
        _release('v0.1.3'),
        _release('v0.1.4', draft: true),
      ];
      var requests = 0;
      final client = MockClient((request) async {
        requests++;
        expect(request.url.host, 'api.github.com');
        return http.Response(jsonEncode(response), 200);
      });
      final service = WindowsUpdateService(
        database: database,
        client: client,
        clock: () => DateTime.utc(2026, 12, 4),
      );
      addTearDown(service.dispose);

      final first = await service.check(force: true);
      final second = await service.check();

      expect(first?.version, 'v0.1.3');
      expect(second?.version, 'v0.1.3');
      expect(requests, 1);
    },
  );
}

Map<String, Object?> _release(
  String version, {
  bool draft = false,
  bool prerelease = false,
}) => {
  'tag_name': version,
  'name': 'Retivox $version',
  'draft': draft,
  'prerelease': prerelease,
  'html_url':
      'https://github.com/SallifanNyagaka/retivox-releases/releases/tag/$version',
  'body': 'Release notes for $version',
  'assets': [
    {
      'name': 'retivox-windows-x64-${version.replaceFirst('v', '')}-setup.exe',
      'browser_download_url':
          'https://github.com/SallifanNyagaka/retivox-releases/releases/download/$version/retivox-windows-x64-${version.replaceFirst('v', '')}-setup.exe',
    },
  ],
};
