import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('shared Flutter UI source is UTF-8 without known mojibake', () {
    const paths = [
      'lib/presentation/screens/subscription_management_card.dart',
      'lib/presentation/screens/account_settings_screen.dart',
      'lib/presentation/screens/role_home_screen.dart',
      'lib/presentation/screens/dashboard_shell.dart',
      'lib/presentation/screens/finance_screen.dart',
      'lib/presentation/screens/login_screen.dart',
    ];
    final mojibakeMarkers = [
      String.fromCharCodes([0x00c2, 0x00b7]),
      String.fromCharCodes([0x00e2, 0x20ac, 0x2122]),
      String.fromCharCodes([0x00e2, 0x20ac, 0x201d]),
      String.fromCharCodes([0x00e2, 0x20ac, 0x00a6]),
      String.fromCharCodes([0x00e2, 0x02c6, 0x2019]),
    ];

    for (final path in paths) {
      final source = utf8.decode(File(path).readAsBytesSync());
      for (final marker in mojibakeMarkers) {
        expect(
          source,
          isNot(contains(marker)),
          reason: '$path contains a known corrupted character sequence.',
        );
      }
    }

    final settingsSource = File(paths[1]).readAsStringSync();
    expect(
      settingsSource,
      contains('Signing out clears this account\u2019s offline access'),
    );
    final paymentSource = File(paths[0]).readAsStringSync();
    expect(paymentSource, contains('Recent payment requests'));
    expect(paymentSource, contains('\u00b7'));
    expect(paymentSource, contains('\u2014'));
  });
}
