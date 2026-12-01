import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retivox_client/presentation/widgets/retivox_card.dart';

void main() {
  testWidgets('RetivoxCard invokes its destination when tapped', (
    tester,
  ) async {
    var taps = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RetivoxCard(
            onTap: () => taps++,
            child: const Text('Sales today'),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Sales today'));
    await tester.pumpAndSettle();

    expect(taps, 1);
  });

  testWidgets('RetivoxCard remains non-interactive without a destination', (
    tester,
  ) async {
    var taps = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RetivoxCard(
            child: TextButton(
              onPressed: () => taps++,
              child: const Text('Existing action'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Existing action'));
    await tester.pumpAndSettle();

    expect(taps, 1);
  });
}
