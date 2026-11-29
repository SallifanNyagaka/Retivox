import 'dart:convert';
import 'dart:async';

import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:retivox_client/core/auth/offline_account_vault.dart';
import 'package:retivox_client/core/auth/retivox_user.dart';
import 'package:retivox_client/core/database/app_database.dart';
import 'package:retivox_client/core/network/backend_health_check.dart';
import 'package:retivox_client/features/sales/sale_repository.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _userId = '11111111-1111-4111-8111-111111111111';
const _businessId = '22222222-2222-4222-8222-222222222222';
const _transactionId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const _productA = '33333333-3333-4333-8333-333333333333';
const _productB = '44444444-4444-4444-8444-444444444444';
const _uomA = '55555555-5555-4555-8555-555555555555';
const _uomB = '66666666-6666-4666-8666-666666666666';
const _owner = RetivoxUser(
  id: _userId,
  businessId: _businessId,
  name: 'Owner',
  email: 'owner@example.test',
  businessName: 'Sample business',
  role: RetivoxRole.owner,
  branches: [BranchAccess(id: 'branch-1', name: 'Branch 1', role: 'owner')],
  currency: 'KES',
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late AppDatabase database;
  late OfflineAccountVault vault;
  late SupabaseClient client;
  late List<Uri> requests;
  late bool rejectSale;
  late bool holdSaleRpc;
  late Completer<void> saleRpcStarted;
  late Completer<void> releaseSaleRpc;
  late Map<String, dynamic>? saleRpcArguments;

  final serverItems = <Map<String, Object?>>[
    {
      'id': '77777777-7777-4777-8777-777777777771',
      'product_id': _productA,
      'recovery_item_id': null,
      'uom_id': _uomA,
      'quantity_in_uom': 2,
      'base_quantity': 12,
      'unit_price_at_sale': 12,
      'line_total': 24,
      'line_discount_amount': 2,
      'net_line_total': 22,
    },
    {
      'id': '77777777-7777-4777-8777-777777777772',
      'product_id': _productB,
      'recovery_item_id': '88888888-8888-4888-8888-888888888881',
      'uom_id': _uomB,
      'quantity_in_uom': 0.5,
      'base_quantity': 1,
      'unit_price_at_sale': 8,
      'line_total': 4,
      'line_discount_amount': 0,
      'net_line_total': 4,
    },
    {
      'id': '77777777-7777-4777-8777-777777777773',
      'product_id': _productB,
      'recovery_item_id': '88888888-8888-4888-8888-888888888882',
      'uom_id': _uomB,
      'quantity_in_uom': 0.5,
      'base_quantity': 1,
      'unit_price_at_sale': 14,
      'line_total': 7,
      'line_discount_amount': 0,
      'net_line_total': 7,
    },
  ];

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    database = AppDatabase(executor: NativeDatabase.memory());
    await database.customSelect('SELECT 1').getSingle();
    vault = OfflineAccountVault(database: database);
    await vault.authorizeAccount(_owner);
    requests = [];
    rejectSale = false;
    holdSaleRpc = false;
    saleRpcStarted = Completer<void>();
    releaseSaleRpc = Completer<void>();
    saleRpcArguments = null;
    client = SupabaseClient(
      'http://localhost:54321',
      'test-publishable-key',
      httpClient: MockClient((request) async {
        requests.add(request.url);
        final path = request.url.path;
        if (path == '/auth/v1/user') {
          return httpResponse({
            'id': _userId,
            'app_metadata': <String, dynamic>{},
            'user_metadata': <String, dynamic>{},
            'aud': 'authenticated',
            'role': 'authenticated',
            'email': 'owner@example.test',
            'created_at': '2025-01-01T00:00:00.000Z',
          }, request: request);
        }
        if (path ==
            '/rest/v1/rpc/dashboard_record_transaction_offline_with_payment_method_v1') {
          saleRpcArguments = jsonDecode(request.body) as Map<String, dynamic>;
          if (holdSaleRpc) {
            if (!saleRpcStarted.isCompleted) saleRpcStarted.complete();
            await releaseSaleRpc.future;
          }
          if (rejectSale) {
            return httpResponse(
              {'message': 'The accepted price is no longer available.'},
              status: 400,
              request: request,
            );
          }
          return httpResponse([
            {
              'transaction_id': _transactionId,
              'status': 'synced',
              'recorded_at': '2026-11-26T10:00:00Z',
              'total_amount': 33,
            },
          ], request: request);
        }
        if (path == '/rest/v1/transactions') {
          return httpResponse({
            'id': _transactionId,
            'subtotal': 35,
            'discount_amount': 2,
            'total_amount': 33,
            'transaction_items': serverItems,
          }, request: request);
        }
        return httpResponse(
          {'message': 'Unexpected request: $path'},
          status: 404,
          request: request,
        );
      }),
    );
    final now = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    String encode(Map<String, Object> value) =>
        base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
    final token =
        '${encode({'alg': 'HS256', 'typ': 'JWT'})}.'
        '${encode({'sub': _userId, 'exp': now + 3600, 'iat': now, 'aud': 'authenticated'})}.'
        'dGVzdA';
    await client.auth.setSession('test-refresh-token', accessToken: token);
    requests.clear();
  });

  tearDown(() async {
    await client.dispose();
    await database.close();
  });

  SaleRepository repository({SupabaseClient? onlineClient}) => SaleRepository(
    database: database,
    vault: vault,
    client: onlineClient,
    backendHealthCheck: BackendHealthCheck(supabaseUrl: '', publishableKey: ''),
  );

  test('confirmed receipt stores exact server lines, totals and stable IDs', () async {
    final saleRepository = repository(onlineClient: client);
    final localId = await saleRepository.recordSale(
      user: _owner,
      branchId: 'branch-1',
      items: [
        {
          'productId': _productA,
          'uomId': _uomA,
          'quantity': 2,
          'recoveryItemId': null,
          'expectedLineTotal': 24,
          'name': 'Case product',
          'unitName': 'Case',
          'previewLineTotal': 24,
        },
        {
          'productId': _productB,
          'uomId': _uomB,
          'quantity': 1,
          'recoveryItemId': 'selected-recovery-item',
          'expectedLineTotal': 11,
          'name': 'Recovered product',
          'unitName': 'Pack',
          'previewLineTotal': 11,
        },
      ],
      paymentMethod: 'cash',
      mpesaReference: '',
      previewTotal: 35,
      amountTendered: 40,
    );
    await saleRepository.waitForActiveSync(_userId);

    final sale = (await saleRepository.listSales(_userId)).single;
    final stored = (await database.salesForAccount(_userId)).single;
    expect(
      stored.readNullable<String>('server_id'),
      _transactionId,
      reason:
          'status=${stored.read<String>('status')} error=${stored.readNullable<String>('error_message')} requests=$requests',
    );
    expect(sale.localId, localId);
    expect(sale.serverId, _transactionId);
    expect(sale.status, 'synced');
    expect(sale.totalAmount, 33);
    expect(sale.subtotalAmount, 35);
    expect(sale.discountAmount, 2);
    expect(
      (saleRpcArguments!['p_items'] as List)
          .map((item) => item['expectedLineTotal']),
      [24, 11],
    );
    expect(sale.items, hasLength(3));
    expect(sale.items.map((item) => item['previewLineTotal']), [24, 4, 7]);
    expect(sale.items.map((item) => item['netLineTotal']), [22, 4, 7]);
    expect(sale.items.map((item) => item['unitPriceAtSale']), [12, 8, 14]);
    expect(sale.items.map((item) => item['unitName']), [
      'Case',
      'Pack',
      'Pack',
    ]);

    final storedRow = (await database.salesForAccount(_userId)).single;
    final savedPayload = await vault.decryptForAccount(
      _userId,
      storedRow.read<String>('encrypted_payload'),
    );
    expect(savedPayload['previewTotal'], 35);
    expect(savedPayload['items'][0]['previewLineTotal'], 24);
    expect(savedPayload['confirmedTotal'], 33);
    expect(savedPayload['confirmedLineItems'], hasLength(3));
    expect(
      requests.where((uri) => uri.path == '/rest/v1/transactions'),
      hasLength(1),
    );
  });

  test('cash sale returns after local save while remote sync is still waiting', () async {
    holdSaleRpc = true;
    final timer = Stopwatch()..start();
    final saleRepository = repository(onlineClient: client);
    final saleFuture = saleRepository.recordSale(
      user: _owner,
      branchId: 'branch-1',
      items: [
        {
          'productId': _productA,
          'uomId': _uomA,
          'quantity': 2,
          'recoveryItemId': null,
          'expectedLineTotal': 24,
          'previewLineTotal': 24,
          'name': 'Case product',
          'unitName': 'Case',
        },
        {
          'productId': _productB,
          'uomId': _uomB,
          'quantity': 1,
          'recoveryItemId': 'selected-recovery-item',
          'expectedLineTotal': 11,
          'previewLineTotal': 11,
          'name': 'Recovered product',
          'unitName': 'Pack',
        },
      ],
      paymentMethod: 'cash',
      mpesaReference: '',
      previewTotal: 35,
      amountTendered: 40,
    );
    await saleRpcStarted.future;
    final localId = await saleFuture.timeout(const Duration(seconds: 2));
    timer.stop();
    final localRow = (await database.salesForAccount(_userId)).single;
    expect(localRow.read<String>('local_id'), localId);
    expect(localRow.read<String>('status'), 'syncing');
    final reservedRows = await database.inventoryAffectingSales(
      _userId,
      'branch-1',
    );
    expect(reservedRows, hasLength(1));
    expect(reservedRows.single.read<String>('local_id'), localId);
    final savedPayload = await vault.decryptForAccount(
      _userId,
      localRow.read<String>('encrypted_payload'),
    );
    expect(savedPayload['items'], hasLength(2));
    final locallyAdjusted = applyLocalSaleQuantities(
      [
        {
          'option_id': 'normal:$_productA',
          'quantity_on_hand': 20,
          'base_quantity_on_hand': 20,
        },
        {
          'option_id': 'recovery:selected-recovery-item',
          'quantity_on_hand': 20,
          'base_quantity_on_hand': 20,
        },
      ],
      [savedPayload],
    );
    expect(locallyAdjusted[0]['base_quantity_on_hand'], 18);
    expect(locallyAdjusted[1]['base_quantity_on_hand'], 19);
    // ignore: avoid_print
    print('CONTROLLED_SYNC_LOCAL_RETURN_MS=${timer.elapsedMilliseconds}');

    releaseSaleRpc.complete();
    await saleRepository.waitForActiveSync(_userId);
    final completedRow = (await database.salesForAccount(_userId)).single;
    expect(completedRow.read<String>('status'), 'synced');
    expect(completedRow.read<String>('local_id'), localId);
  });

  test('mobile manual cash-equivalent returns while sync continues', () async {
    holdSaleRpc = true;
    final saleRepository = repository(onlineClient: client);
    final saleFuture = saleRepository.recordSale(
      user: _owner,
      branchId: 'branch-1',
      items: [
        {
          'productId': _productA,
          'uomId': _uomA,
          'quantity': 2,
          'recoveryItemId': null,
          'expectedLineTotal': 24,
          'previewLineTotal': 24,
          'name': 'Case product',
          'unitName': 'Case',
        },
        {
          'productId': _productB,
          'uomId': _uomB,
          'quantity': 1,
          'recoveryItemId': 'selected-recovery-item',
          'expectedLineTotal': 11,
          'previewLineTotal': 11,
          'name': 'Recovered product',
          'unitName': 'Pack',
        },
      ],
      paymentMethod: 'mpesa_manual',
      mpesaReference: 'SBF92JK12',
      previewTotal: 35,
      amountTendered: 35,
    );
    await saleRpcStarted.future;
    final localId = await saleFuture.timeout(const Duration(seconds: 2));
    expect((await database.salesForAccount(_userId)).single.read<String>('status'), 'syncing');
    expect(saleRpcArguments?['p_payment_method'], 'mpesa_manual');
    expect(saleRpcArguments?['p_reference_code'], 'SBF92JK12');

    releaseSaleRpc.complete();
    await saleRepository.waitForActiveSync(_userId);
    expect((await database.salesForAccount(_userId)).single.read<String>('local_id'), localId);
  });

  test('M-PESA prompt checkout still waits for the server payment attempt', () async {
    holdSaleRpc = true;
    final saleRepository = repository(onlineClient: client);
    final saleFuture = saleRepository.recordSale(
      user: _owner,
      branchId: 'branch-1',
      items: [
        {
          'productId': _productA,
          'uomId': _uomA,
          'quantity': 2,
          'recoveryItemId': null,
          'expectedLineTotal': 24,
          'previewLineTotal': 24,
          'name': 'Case product',
          'unitName': 'Case',
        },
        {
          'productId': _productB,
          'uomId': _uomB,
          'quantity': 1,
          'recoveryItemId': 'selected-recovery-item',
          'expectedLineTotal': 11,
          'previewLineTotal': 11,
          'name': 'Recovered product',
          'unitName': 'Pack',
        },
      ],
      paymentMethod: 'mpesa_stk',
      mpesaReference: '',
      paymentPhone: '0712345678',
      previewTotal: 35,
      amountTendered: 35,
    );
    await saleRpcStarted.future;
    var completedBeforePaymentAttempt = false;
    saleFuture.then((_) => completedBeforePaymentAttempt = true);
    expect(completedBeforePaymentAttempt, isFalse);

    releaseSaleRpc.complete();
    final localId = await saleFuture;
    final sale = (await saleRepository.listSales(_userId)).single;
    expect(sale.localId, localId);
    expect(sale.status, 'synced');
    expect(sale.paymentMethod, 'mpesa_stk');
    expect(sale.paymentPhone, '0712345678');
    expect(saleRpcArguments?['p_payment_method'], 'mpesa_manual');
    expect(saleRpcArguments?['p_reference_code'], 'STK-PENDING:$localId');
  });

  test(
    'offline pending receipt keeps cashier prices and pending status',
    () async {
      final offline = repository();
      await offline.recordSale(
        user: _owner,
        branchId: 'branch-1',
        items: [
          {
            'productId': _productA,
            'uomId': _uomA,
            'quantity': 2,
            'name': 'Case product',
            'unitName': 'Case',
            'previewLineTotal': 20,
          },
        ],
        paymentMethod: 'cash',
        mpesaReference: '',
        previewTotal: 20,
        amountTendered: 20,
      );

      final sale = (await offline.listSales(_userId)).single;
      expect(sale.status, 'pending_sync');
      expect(sale.totalAmount, 20);
      expect(sale.items.single['previewLineTotal'], 20);
      expect(sale.subtotalAmount, isNull);
      expect(requests, isEmpty);
    },
  );

  test(
    'server rejection does not mark the sale confirmed or fetch details',
    () async {
      rejectSale = true;
      final saleRepository = repository(onlineClient: client);
      await saleRepository.recordSale(
        user: _owner,
        branchId: 'branch-1',
        items: [
          {
            'productId': _productA,
            'uomId': _uomA,
            'quantity': 2,
            'name': 'Case product',
            'unitName': 'Case',
            'previewLineTotal': 20,
          },
        ],
        paymentMethod: 'cash',
        mpesaReference: '',
        previewTotal: 20,
        amountTendered: 20,
      );
    await saleRepository.waitForActiveSync(_userId);

      final sale = (await saleRepository.listSales(_userId)).single;
      expect(sale.status, 'needs_correction');
      expect(sale.serverId, isNull);
      expect(sale.totalAmount, 20);
      expect(
        requests.where((uri) => uri.path == '/rest/v1/transactions'),
        isEmpty,
      );
    },
  );
}

http.Response httpResponse(
  Object body, {
  int status = 200,
  required http.Request request,
}) => http.Response(
  jsonEncode(body),
  status,
  headers: const {'content-type': 'application/json'},
  request: request,
);
