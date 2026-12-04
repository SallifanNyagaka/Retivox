import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/services/windows_update_service.dart';

Future<void> showWindowsUpdateDialog({
  required BuildContext context,
  required WindowsUpdateRelease release,
  required Future<void> Function(String version) onRemindLater,
}) async {
  await showDialog<void>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: Text('Retivox ${release.version} is available'),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Installed version: $retivoxCurrentVersion'),
              const SizedBox(height: 6),
              Text('New version: ${release.version}'),
              const SizedBox(height: 14),
              Text(release.title, style: Theme.of(dialogContext).textTheme.titleMedium),
              if (release.releaseNotes.isNotEmpty) ...[
                const SizedBox(height: 8),
                SelectableText(release.releaseNotes),
              ],
              const SizedBox(height: 14),
              Text(
                'Download from the official GitHub release. Close Retivox before running the installer. The installer is user initiated; Retivox will not install or restart itself. Keep the device online before installing so pending changes can sync.',
                style: Theme.of(dialogContext).textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              const Text('Windows may show an unknown-publisher warning until Retivox has trusted code signing.'),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () async {
            await onRemindLater(release.version);
            if (dialogContext.mounted) Navigator.pop(dialogContext);
          },
          child: const Text('Remind me later'),
        ),
        TextButton(
          onPressed: () => Navigator.pop(dialogContext),
          child: const Text('Close'),
        ),
        FilledButton.icon(
          onPressed: () async {
            final opened = await launchUrl(release.installerUrl, mode: LaunchMode.externalApplication);
            if (dialogContext.mounted) {
              Navigator.pop(dialogContext);
              if (!opened) {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not open the official release download.')));
              }
            }
          },
          icon: const Icon(Icons.download_outlined),
          label: const Text('Open official download'),
        ),
      ],
    ),
  );
}
