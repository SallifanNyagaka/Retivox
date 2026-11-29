import 'dart:async';
import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:retivox_client/core/auth/offline_account_vault.dart';
import 'package:retivox_client/core/auth/retivox_user.dart';
import 'package:retivox_client/core/database/app_database.dart';
import 'package:retivox_client/core/network/backend_health_check.dart';
import 'package:retivox_client/features/dashboard/dashboard_repository.dart';
import 'package:retivox_client/features/sales/sale_repository.dart';
import 'package:retivox_client/presentation/screens/pos_screen.dart';
import 'package:retivox_client/presentation/widgets/retivox_button.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _ownerId = '11111111-1111-4111-8111-111111111111';
const _businessId = '22222222-2222-4222-8222-222222222222';
const _branch1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const _branch2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const _product1 = '33333333-3333-4333-8333-333333333333';
const _product2 = '55555555-5555-4555-8555-555555555555';
const _uomId = '44444444-4444-4444-8444-444444444444';

const _owner = RetivoxUser(
  id: _ownerId,
  businessId: _businessId,
  name: 'Owner',
  email: 'owner@example.test',
  businessName: 'Sample business',
  role: RetivoxRole.owner,
  branches: [
    BranchAccess(id: _branch1, name: 'Branch 1', role: 'owner'),
    BranchAccess(id: _branch2, name: 'Branch 2', role: 'owner'),
  ],
  currency: 'KES',
);

Map<String, dynamic> _product({
  required String id,
  required String name,
  required double price,
  required double stock,
  required String barcode,
  List<Map<String, dynamic>>? units,
}) => {
  'option_id': 'normal:$id',
  'product_id': id,
  'name': name,
  'sku': 'SKU-${id.substring(0, 4)}',
  'selling_price': price,
  'pricing_method': 'fixed_price',
  'rounding_rule': 'none',
  'pricing_options': const [],
  'uom_options':
      units ??
      const [
        {
          'id': _uomId,
          'name': 'Each',
          'abbreviation': 'ea',
          'conversionFactor': 1,
          'isBaseUnit': true,
          'isBaseUom': true,
          'isDefaultSaleUom': true,
          'isDefaultPurchaseUom': true,
        },
      ],
  'quantity_on_hand': stock,
  'quantity_reserved': 0,
  'base_quantity_on_hand': stock,
  'base_quantity_reserved': 0,
  'recovery_item_id': null,
  'stock_source': 'normal',
  'barcodes': [barcode],
};

class _PosHarness {
  _PosHarness(this.database, this.vault) {
    releaseCatalog = {_branch1: Completer<void>(), _branch2: Completer<void>()};
    catalogStarted = {_branch1: Completer<void>(), _branch2: Completer<void>()};
    catalogResponseReturned = {
      _branch1: Completer<void>(),
      _branch2: Completer<void>(),
    };
    barcodeResponses = {
      _branch1: Completer<void>(),
      _branch2: Completer<void>(),
    };
    serverCatalogs = {
      _branch1: [
        _product(
          id: _product1,
          name: 'Grade Eggs',
          price: 10,
          stock: 10,
          barcode: 'EGGS-123',
        ),
      ],
      _branch2: [
        _product(
          id: _product2,
          name: 'Fresh Milk',
          price: 25,
          stock: 8,
          barcode: 'MILK-456',
        ),
      ],
    };
  }

  final AppDatabase database;
  final OfflineAccountVault vault;
  final heldBranches = <String>{_branch1, _branch2};
  late final Map<String, Completer<void>> releaseCatalog;
  late final Map<String, Completer<void>> catalogStarted;
  late final Map<String, Completer<void>> catalogResponseReturned;
  late final Map<String, Completer<void>> barcodeResponses;
  late final Map<String, List<Map<String, dynamic>>> serverCatalogs;
  Completer<void> authGetUserStarted = Completer<void>();
  Completer<void> releaseAuthGetUser = Completer<void>();
  final saleRpcStarted = Completer<void>();
  final releaseSaleRpc = Completer<void>();
  final recordedRpcBodies = <Map<String, dynamic>>[];
  final catalogFailures = <String>{};
  bool holdAuthGetUser = false;
  bool holdSaleRpc = false;
  SupabaseClient? client;
  SaleRepository? repository;

  Future<void> cacheInitialCatalog({
    List<Map<String, dynamic>>? branch1,
    List<Map<String, dynamic>>? branch2,
  }) async {
    await vault.cacheValue(_owner, 'sale-products-server:$_branch1', {
      'rows': branch1 ?? serverCatalogs[_branch1]!,
      'applied_local_sale_ids': <String>[],
    });
    await vault.cacheValue(_owner, 'sale-products-server:$_branch2', {
      'rows': branch2 ?? serverCatalogs[_branch2]!,
      'applied_local_sale_ids': <String>[],
    });
  }

  Future<List<Map<String, dynamic>>?> cachedCatalog(String branchId) async {
    final snapshot = await vault.readCachedValue<Map<String, dynamic>>(
      _owner,
      'sale-products-server:$branchId',
    );
    final rows = snapshot?['rows'];
    if (rows is! List) return null;
    return rows
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList();
  }

  void createClient() {
    client = SupabaseClient(
      'http://localhost:54321',
      'test-publishable-key',
      httpClient: MockClient(_handleRequest),
    );
    repository = SaleRepository(
      database: database,
      vault: vault,
      client: client,
      backendHealthCheck: BackendHealthCheck(
        supabaseUrl: '',
        publishableKey: '',
      ),
    );
  }

  Future<http.Response> _handleRequest(http.Request request) async {
    final path = request.url.path;
    if (path == '/auth/v1/user') {
      if (holdAuthGetUser) {
        if (!authGetUserStarted.isCompleted) authGetUserStarted.complete();
        await releaseAuthGetUser.future;
      }
      return http.Response(
        jsonEncode({
          'id': _ownerId,
          'app_metadata': <String, dynamic>{},
          'user_metadata': <String, dynamic>{},
          'aud': 'authenticated',
          'role': 'authenticated',
          'email': _owner.email,
          'created_at': '2025-01-01T00:00:00.000Z',
        }),
        200,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    }
    if (path == '/rest/v1/rpc/employee_available_products') {
      final body = jsonDecode(request.body) as Map<String, dynamic>;
      final branchId = body['p_branch_id'] as String;
      final started = catalogStarted[branchId]!;
      if (!started.isCompleted) started.complete();
      final release = releaseCatalog[branchId]!;
      if (heldBranches.contains(branchId) && !release.isCompleted) {
        await release.future;
      }
      final returned = catalogResponseReturned[branchId]!;
      if (!returned.isCompleted) returned.complete();
      if (catalogFailures.contains(branchId)) {
        return http.Response(
          jsonEncode({'message': 'Controlled catalog refresh failure'}),
          503,
          headers: {'content-type': 'application/json'},
          request: request,
        );
      }
      return http.Response(
        jsonEncode(serverCatalogs[branchId]),
        200,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    }
    if (path == '/rest/v1/product_barcodes') {
      final rows = serverCatalogs.values
          .expand((products) => products)
          .map(
            (product) => {
              'product_id': product['product_id'],
              'code': (product['barcodes'] as List).first,
            },
          )
          .toList();
      if (!barcodeResponses[_branch1]!.isCompleted) {
        barcodeResponses[_branch1]!.complete();
      }
      return http.Response(
        jsonEncode(rows),
        200,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    }
    if (path == '/rest/v1/transactions') {
      final item = recordedRpcBodies.last['p_items'] as List;
      final first = item.first as Map<String, dynamic>;
      final quantity = double.parse(first['quantity'].toString());
      final total = double.parse(first['previewLineTotal'].toString());
      return http.Response(
        jsonEncode({
          'id': '66666666-6666-4666-8666-666666666666',
          'subtotal': total,
          'discount_amount': 0,
          'total_amount': total,
          'transaction_items': [
            {
              'id': '77777777-7777-4777-8777-777777777777',
              'product_id': first['productId'],
              'recovery_item_id': first['recoveryItemId'],
              'uom_id': first['uomId'],
              'quantity_in_uom': quantity,
              'base_quantity': quantity,
              'unit_price_at_sale': total / quantity,
              'line_total': total,
              'line_discount_amount': 0,
              'net_line_total': total,
            },
          ],
        }),
        200,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    }
    if (path.endsWith('_record_transaction_offline_with_payment_method_v1')) {
      final body = jsonDecode(request.body) as Map<String, dynamic>;
      recordedRpcBodies.add(body);
      if (holdSaleRpc) {
        if (!saleRpcStarted.isCompleted) saleRpcStarted.complete();
        await releaseSaleRpc.future;
      }
      return http.Response(
        jsonEncode([
          {
            'transaction_id': '66666666-6666-4666-8666-666666666666',
            'status': 'completed',
            'recorded_at': DateTime.utc(2026).toIso8601String(),
            'total_amount':
                body['p_items'] is List && (body['p_items'] as List).isNotEmpty
                ? (body['p_items'] as List).fold<double>(
                    0,
                    (total, item) =>
                        total +
                        double.parse(
                          (item as Map<String, dynamic>)['previewLineTotal']
                              .toString(),
                        ),
                  )
                : 0,
          },
        ]),
        200,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    }
    throw StateError('Unexpected request: ${request.method} ${request.url}');
  }

  Widget screen() => MaterialApp(
    home: PosScreen(
      user: _owner,
      repository: repository!,
      dashboardRepository: DashboardRepository(
        vault: vault,
        client: null,
        backendHealthCheck: BackendHealthCheck(
          supabaseUrl: '',
          publishableKey: '',
        ),
      ),
      onSignOut: () {},
    ),
  );

  Future<void> installAuthenticatedSession() async {
    final now = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    String encode(Map<String, Object> value) =>
        base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
    final token =
        '${encode({'alg': 'HS256', 'typ': 'JWT'})}.'
        '${encode({'sub': _ownerId, 'exp': now + 3600, 'iat': now, 'aud': 'authenticated'})}.'
        'dGVzdA';
    await client!.auth.setSession('test-refresh-token', accessToken: token);
  }

  void releaseBranch(String branchId) {
    final completer = releaseCatalog[branchId]!;
    if (!completer.isCompleted) completer.complete();
  }

  void resetAuthGate() {
    authGetUserStarted = Completer<void>();
    releaseAuthGetUser = Completer<void>();
  }

  Future<void> dispose() async {
    for (final completer in releaseCatalog.values) {
      if (!completer.isCompleted) completer.complete();
    }
    if (!releaseAuthGetUser.isCompleted) releaseAuthGetUser.complete();
    if (!releaseSaleRpc.isCompleted) releaseSaleRpc.complete();
    await client?.dispose();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late AppDatabase database;
  late OfflineAccountVault vault;
  late _PosHarness harness;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    database = AppDatabase(executor: NativeDatabase.memory());
    await database.customSelect('SELECT 1').getSingle();
    vault = OfflineAccountVault(database: database);
    await vault.authorizeAccount(_owner);
    harness = _PosHarness(database, vault)..createClient();
    await harness.cacheInitialCatalog();
    const connectivity = MethodChannel(
      'dev.fluttercommunity.plus/connectivity',
    );
    const connectivityEvents = EventChannel(
      'dev.fluttercommunity.plus/connectivity_status',
    );
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(
      connectivity,
      (_) async => <String>['none'],
    );
    messenger.setMockStreamHandler(
      connectivityEvents,
      MockStreamHandler.inline(
        onListen: (_, events) => events.success(<String>['none']),
      ),
    );
  });

  tearDown(() async {
    await harness.dispose();
    await database.close();
    const connectivity = MethodChannel(
      'dev.fluttercommunity.plus/connectivity',
    );
    const connectivityEvents = EventChannel(
      'dev.fluttercommunity.plus/connectivity_status',
    );
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(connectivity, null);
    messenger.setMockStreamHandler(connectivityEvents, null);
  });

  Future<void> mountPos(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1400, 1400);
    tester.view.devicePixelRatio = 1;
    await tester.pumpWidget(harness.screen());
    await _pumpUntil(
      tester,
      () => harness.catalogStarted[_branch1]!.isCompleted,
    );
    await tester.pump();
    expect(find.text('Grade Eggs'), findsOneWidget);
  }

  testWidgets(
    'cached products can be searched and scanned before an unchanged refresh finishes',
    (tester) async {
      await mountPos(tester);
      expect(harness.releaseCatalog[_branch1]!.isCompleted, isFalse);

      final search = find.byType(TextField).first;
      await tester.enterText(search, 'Grade');
      await tester.pump();
      expect(find.text('Grade Eggs'), findsOneWidget);
      await tester.enterText(search, '');
      await tester.pump();

      await _addProduct(tester, 'Grade Eggs');
      expect(find.text('1 item(s) selected'), findsOneWidget);
      expect(harness.releaseCatalog[_branch1]!.isCompleted, isFalse);

      await tester.tap(find.text('Use scanner'));
      await tester.pump();
      await tester.enterText(search, 'EGGS-123');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(find.text('Add to sale'), findsOneWidget);
      await tester.tap(find.text('Add to sale'));
      await tester.pumpAndSettle();
      expect(find.text('Scan another product?'), findsOneWidget);
      await tester.tap(find.text('Done'));
      await tester.pumpAndSettle();
      expect(find.text('1 item(s) selected'), findsOneWidget);

      harness.releaseBranch(_branch1);
      await _waitForSignal(
        tester,
        harness.catalogResponseReturned[_branch1]!.future,
      );
      await tester.pump();
      await _waitForCachedName(tester, harness, _branch1, 'Grade Eggs');
      expect(find.text('Review 1 cart item(s) before checkout.'), findsNothing);
      expect(_completeSaleButton(tester).onPressed, isNotNull);
      expect(find.text('2'), findsWidgets);
    },
  );

  testWidgets(
    'changed price blocks checkout until accepted and updates the total',
    (tester) async {
      await mountPos(tester);
      await _addProduct(tester, 'Grade Eggs');
      harness.serverCatalogs[_branch1] = [
        _product(
          id: _product1,
          name: 'Grade Eggs',
          price: 15,
          stock: 10,
          barcode: 'EGGS-123',
        ),
      ];
      harness.releaseBranch(_branch1);
      await _waitForSignal(
        tester,
        harness.catalogResponseReturned[_branch1]!.future,
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('Price changed:'), findsOneWidget);
      expect(_completeSaleButton(tester).onPressed, isNull);
      expect(await database.countSalesForAccount(_ownerId), 0);
      await tester.tap(find.text('Complete sale'));
      await tester.pump();
      expect(await database.countSalesForAccount(_ownerId), 0);
      await tester.tap(find.text('Accept updated price'));
      await tester.pump();
      expect(find.textContaining('Price changed:'), findsNothing);
      expect(find.text('KES 15.00'), findsWidgets);
      expect(_completeSaleButton(tester).onPressed, isNotNull);
    },
  );

  testWidgets(
    'insufficient stock blocks checkout and reducing quantity resolves it',
    (tester) async {
      await mountPos(tester);
      await _addProduct(tester, 'Grade Eggs', quantity: '2');
      harness.serverCatalogs[_branch1] = [
        _product(
          id: _product1,
          name: 'Grade Eggs',
          price: 10,
          stock: 1,
          barcode: 'EGGS-123',
        ),
      ];
      harness.releaseBranch(_branch1);
      await _waitForCachedName(tester, harness, _branch1, 'Grade Eggs');
      await tester.pump();

      expect(find.textContaining('Available: 1 base units'), findsOneWidget);
      expect(_completeSaleButton(tester).onPressed, isNull);
      await tester.tap(find.byIcon(Icons.remove_circle_outline).first);
      await tester.pump();
      expect(find.textContaining('Available: 1 base units'), findsNothing);
      expect(_completeSaleButton(tester).onPressed, isNotNull);
      expect(await database.countSalesForAccount(_ownerId), 0);
    },
  );

  testWidgets('deactivated product stays unavailable in cart until removed', (
    tester,
  ) async {
    await mountPos(tester);
    await _addProduct(tester, 'Grade Eggs');
    harness.serverCatalogs[_branch1] = [];
    harness.releaseBranch(_branch1);
    await _waitForSignal(
      tester,
      harness.catalogResponseReturned[_branch1]!.future,
    );
    await _waitForCachedEmpty(tester, harness, _branch1);
    await _pumpUntil(
      tester,
      () => find
          .text('This product is no longer available in this branch.')
          .evaluate()
          .isNotEmpty,
    );
    expect(_completeSaleButton(tester).onPressed, isNull);
    await tester.tap(find.byIcon(Icons.delete_outline).first);
    await tester.pump();
    expect(find.textContaining('no longer available'), findsNothing);
    expect(find.text('0 item(s) selected'), findsOneWidget);
    expect(await database.countSalesForAccount(_ownerId), 0);
  });

  testWidgets('refresh failure preserves cached products for offline POS', (
    tester,
  ) async {
    await mountPos(tester);
    harness.catalogFailures.add(_branch1);
    harness.releaseBranch(_branch1);
    await _waitForSignal(
      tester,
      harness.catalogResponseReturned[_branch1]!.future,
    );
    await tester.pump();

    expect(find.text('Grade Eggs'), findsOneWidget);
    await _addProduct(tester, 'Grade Eggs');
    expect(find.text('1 item(s) selected'), findsOneWidget);
    expect(_completeSaleButton(tester).onPressed, isNotNull);
    expect(await database.countSalesForAccount(_ownerId), 0);
  });

  testWidgets(
    'stale branch refresh cannot replace the selected branch catalog',
    (tester) async {
      await mountPos(tester);
      final branchPicker = find.byWidgetPredicate(
        (widget) =>
            widget is DropdownButtonFormField<String> &&
            widget.decoration.labelText == 'Active branch',
      );
      await tester.tap(branchPicker);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Branch 2').last);
      await _waitForSignal(tester, harness.catalogStarted[_branch2]!.future);
      expect(find.text('Fresh Milk'), findsOneWidget);

      harness.serverCatalogs[_branch1] = [
        _product(
          id: _product1,
          name: 'Stale Branch 1 Product',
          price: 30,
          stock: 10,
          barcode: 'STALE-1',
        ),
      ];
      harness.serverCatalogs[_branch2] = [
        _product(
          id: _product2,
          name: 'Updated Branch 2 Product',
          price: 25,
          stock: 8,
          barcode: 'MILK-456',
        ),
      ];
      harness.releaseBranch(_branch2);
      await _waitForSignal(
        tester,
        harness.catalogResponseReturned[_branch2]!.future,
      );
      await tester.pumpAndSettle();
      harness.releaseBranch(_branch1);
      await _waitForSignal(
        tester,
        harness.catalogResponseReturned[_branch1]!.future,
      );
      await tester.pump();

      expect(find.text('Updated Branch 2 Product'), findsOneWidget);
      expect(find.text('Stale Branch 1 Product'), findsNothing);
    },
  );

  testWidgets('disposing POS ignores a late catalog response', (tester) async {
    await mountPos(tester);
    await tester.pumpWidget(const SizedBox.shrink());
    harness.serverCatalogs[_branch1] = [
      _product(
        id: _product1,
        name: 'Late Product',
        price: 10,
        stock: 10,
        barcode: 'LATE-1',
      ),
    ];
    harness.releaseBranch(_branch1);
    await _waitForSignal(
      tester,
      harness.catalogResponseReturned[_branch1]!.future,
    );
    await tester.pump();
    expect(tester.takeException(), isNull);
  });

  testWidgets('offline POS hides online-only M-PESA prompt option', (
    tester,
  ) async {
    await mountPos(tester);
    final paymentMethod = find.byWidgetPredicate(
      (widget) =>
          widget is DropdownButtonFormField<String> &&
          widget.initialValue == 'cash',
    );
    await tester.tap(paymentMethod);
    await tester.pumpAndSettle();
    expect(find.text('Cash'), findsWidgets);
    expect(find.text('Mobile manual'), findsOneWidget);
    expect(find.text('M-PESA prompt (online)'), findsNothing);
    await tester.tapAt(const Offset(20, 20));
    await tester.pump();

    final creditSwitch = find.byType(SwitchListTile);
    expect(creditSwitch, findsOneWidget);
    await tester.ensureVisible(creditSwitch);
    await tester.tap(creditSwitch);
    await tester.pump();
    expect(find.text('Customer name *'), findsOneWidget);
    expect(find.text('Customer phone *'), findsOneWidget);
    expect(find.text('Expected payment date *'), findsOneWidget);
    final switchWidget = tester.widget<SwitchListTile>(creditSwitch);
    expect(switchWidget.value, isTrue);
    await tester.tap(creditSwitch);
    await tester.pump();
    expect(find.text('Customer name *'), findsNothing);
  });

  testWidgets(
    'refresh during checkout preserves the cashier-confirmed line snapshot',
    (tester) async {
      await mountPos(tester);
      await _addProduct(tester, 'Grade Eggs');
      await harness.installAuthenticatedSession();
      harness.resetAuthGate();
      harness.holdAuthGetUser = true;
      harness.holdSaleRpc = true;

      await tester.ensureVisible(find.text('Complete sale'));
      await tester.tap(find.text('Complete sale'));
      await _waitForSignal(tester, harness.authGetUserStarted.future);
      await _pumpUntil(
        tester,
        () => find.text('Sale recorded successfully. Saved locally and queued for sync.').evaluate().isNotEmpty,
      );
      expect(await database.countSalesForAccount(_ownerId), 1);

      harness.serverCatalogs[_branch1] = [
        _product(
          id: _product1,
          name: 'Grade Eggs',
          price: 20,
          stock: 10,
          barcode: 'EGGS-123',
        ),
      ];
      harness.releaseBranch(_branch1);
      await _waitForSignal(
        tester,
        harness.catalogResponseReturned[_branch1]!.future,
      );
      await tester.pump(const Duration(milliseconds: 16));
      final localRows = await database.pendingSales(_ownerId);
      expect(localRows, hasLength(1));
      final payload = await vault.decryptForAccount(
        _ownerId,
        localRows.single.read<String>('encrypted_payload'),
      );
      expect(payload['previewTotal'], 10);
      expect((payload['items'] as List).single['previewLineTotal'], 10);

      harness.releaseAuthGetUser.complete();
      await _waitForSignal(tester, harness.saleRpcStarted.future);
      expect(harness.recordedRpcBodies, hasLength(1));
      final rpcItem =
          (harness.recordedRpcBodies.single['p_items'] as List).single
              as Map<String, dynamic>;
      expect(rpcItem['previewLineTotal'], 10);
      expect(rpcItem['expectedLineTotal'], 10);
      harness.releaseSaleRpc.complete();
      await tester.runAsync(() async {
        for (var attempt = 0; attempt < 100; attempt++) {
          final rows = await database.salesForAccount(_ownerId);
          if (rows.any((row) => row.read<String>('status') == 'synced')) return;
          await Future<void>.delayed(const Duration(milliseconds: 1));
        }
      });
      await tester.pump();
      final sales = await database.salesForAccount(_ownerId);
      expect(sales, hasLength(1));
      expect(sales.single.read<String>('status'), 'synced');
    },
  );
}

RetivoxButton _completeSaleButton(WidgetTester tester) => tester
    .widget<RetivoxButton>(find.widgetWithText(RetivoxButton, 'Complete sale'));

Future<void> _addProduct(
  WidgetTester tester,
  String productName, {
  String quantity = '1',
}) async {
  await tester.ensureVisible(find.text(productName).first);
  await tester.tap(find.text(productName).first);
  await tester.pumpAndSettle();
  if (quantity != '1') {
    final quantityField = find.byWidgetPredicate(
      (widget) =>
          widget is TextField && widget.decoration?.labelText == 'Quantity',
    );
    await tester.enterText(quantityField, quantity);
  }
  await tester.tap(find.text('Add to sale'));
  await tester.pumpAndSettle();
}

Future<void> _pumpUntil(WidgetTester tester, bool Function() ready) async {
  for (var attempt = 0; attempt < 200 && !ready(); attempt++) {
    await tester.pump(const Duration(milliseconds: 16));
  }
  expect(ready(), isTrue, reason: 'Expected the controlled async step to run.');
}

Future<void> _waitForSignal(WidgetTester tester, Future<void> signal) async {
  await tester.runAsync(() => signal.timeout(const Duration(seconds: 5)));
  await tester.pump();
}

Future<void> _waitForCachedName(
  WidgetTester tester,
  _PosHarness harness,
  String branchId,
  String name,
) async {
  await _waitForCatalogRow(
    tester,
    harness,
    branchId,
    (row) => row['name'] == name,
  );
}

Future<void> _waitForCatalogRow(
  WidgetTester tester,
  _PosHarness harness,
  String branchId,
  bool Function(Map<String, dynamic>) matches,
) async {
  final found = await tester.runAsync(() async {
    for (var attempt = 0; attempt < 300; attempt++) {
      final rows = await harness.cachedCatalog(branchId);
      if (rows?.any(matches) ?? false) return true;
      await Future<void>.delayed(const Duration(milliseconds: 1));
    }
    return false;
  });
  expect(found, isTrue, reason: 'Expected catalog cache update.');
  await tester.pump();
}

Future<void> _waitForCachedEmpty(
  WidgetTester tester,
  _PosHarness harness,
  String branchId,
) async {
  final empty = await tester.runAsync(() async {
    for (var attempt = 0; attempt < 300; attempt++) {
      final rows = await harness.cachedCatalog(branchId);
      if (rows != null && rows.isEmpty) return true;
      await Future<void>.delayed(const Duration(milliseconds: 1));
    }
    return false;
  });
  expect(empty, isTrue, reason: 'Expected cached catalog to be empty.');
  await tester.pump();
}
