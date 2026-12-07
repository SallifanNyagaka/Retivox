import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:retivox_client/core/auth/offline_account_vault.dart';
import 'package:retivox_client/core/auth/retivox_user.dart';
import 'package:retivox_client/core/database/app_database.dart';
import 'package:retivox_client/core/network/backend_health_check.dart';
import 'package:retivox_client/core/network/web_api_client.dart';
import 'package:retivox_client/features/dashboard/dashboard_repository.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _userId = '11111111-1111-4111-8111-111111111111';
const _businessId = '22222222-2222-4222-8222-222222222222';
const _branchId = '33333333-3333-4333-8333-333333333333';
const _owner = RetivoxUser(
  id: _userId,
  businessId: _businessId,
  name: 'Owner',
  email: 'owner@example.test',
  businessName: 'Sample business',
  role: RetivoxRole.owner,
  branches: [],
  currency: 'KES',
);
const _employee = RetivoxUser(
  id: _userId,
  businessId: _businessId,
  name: 'Employee',
  email: 'owner@example.test',
  businessName: 'Sample business',
  role: RetivoxRole.employee,
  branches: [],
  currency: 'KES',
);

class _LifecycleApi extends WebApiClient {
  _LifecycleApi() : super(baseUrl: 'http://localhost', supabase: null);

  String? path;
  Map<String, Object?>? payload;

  @override
  Future<Map<String, dynamic>> post(
    String path,
    Map<String, Object?> body,
  ) async {
    this.path = path;
    payload = body;
    return {'operationId': 'test-operation', 'status': 'completed'};
  }
}

void main() {
  late AppDatabase database;
  late OfflineAccountVault vault;
  late HttpServer healthServer;
  late SupabaseClient supabase;
  late MockClient testHttpClient;
  late List<Uri> requests;
  late List<Uri> requestStarts;
  late List<http.Request> financeReadRequests;
  late List<Map<String, dynamic>> requestBodies;
  var failCreditAlerts = false;
  var delayOwnerOverviewReads = false;
  var releaseOwnerOverviewReadsTogether = false;
  var ownerOverviewReadDelay = const Duration(milliseconds: 60);
  var activeOwnerOverviewReads = 0;
  var maxActiveOwnerOverviewReads = 0;
  late Completer<void> ownerOverviewReadsStarted;
  var delayFinanceReads = false;
  var failFinanceExpenses = false;
  var activeFinanceReadGroup = <String, int>{};
  var maxFinanceReadGroup = <String, int>{};
  var financeReadDelay = const Duration(milliseconds: 35);

  String? financeReadGroup(Uri uri) {
    if (uri.path == '/rest/v1/transactions' ||
        uri.path == '/rest/v1/inventory_loss_events' ||
        uri.path == '/rest/v1/finance_expenses' ||
        uri.path ==
            '/rest/v1/rpc/owner_pending_employee_inventory_loss_reports') {
      return 'core';
    }
    if (uri.path == '/rest/v1/branch_cash_deposits' ||
        uri.path == '/rest/v1/finance_recurring_expense_templates' ||
        uri.path == '/rest/v1/finance_recurring_expense_instances' ||
        (uri.path == '/rest/v1/payments' &&
            !uri.queryParameters['select'].toString().contains(
              'transaction_id',
            )) ||
        uri.path == '/rest/v1/receivable_account_balances') {
      return 'finance';
    }
    if (uri.path == '/rest/v1/transaction_items' ||
        (uri.path == '/rest/v1/payments' &&
            uri.queryParameters['select'].toString().contains(
              'transaction_id',
            ))) {
      return 'credit';
    }
    return null;
  }

  Map<String, dynamic> responseBody(http.Request request) {
    final uri = request.url;
    requests.add(uri);
    if (uri.path == '/auth/v1/user') {
      return {
        'id': _userId,
        'app_metadata': <String, dynamic>{},
        'user_metadata': <String, dynamic>{},
        'aud': 'authenticated',
        'role': 'authenticated',
        'email': 'owner@example.test',
        'created_at': '2025-01-01T00:00:00.000Z',
      };
    }
    if (uri.path == '/rest/v1/rpc/desktop_overview_detailed') return {};
    if (uri.path == '/rest/v1/notifications') return {'rows': <dynamic>[]};
    if (uri.path == '/rest/v1/branches') {
      return {
        'rows': [
          {'id': _branchId, 'name': 'Main branch'},
        ],
      };
    }
    if (uri.path == '/rest/v1/transactions' &&
        uri.queryParameters['select'].toString().contains(
          'transaction_items',
        )) {
      return {
        'rows': [
          {
            'id': 'sale-1',
            'total_amount': 100,
            'discount_amount': 0,
            'is_credit_sale': true,
            'recorded_at': '2026-11-27T09:00:00Z',
            'branch_id': _branchId,
            'branches': {'name': 'Main branch'},
            'transaction_items': <Map<String, dynamic>>[],
          },
        ],
      };
    }
    if (uri.path == '/rest/v1/inventory_loss_events' ||
        uri.path == '/rest/v1/finance_expenses' ||
        uri.path == '/rest/v1/branch_cash_deposits' ||
        uri.path == '/rest/v1/finance_recurring_expense_templates' ||
        uri.path == '/rest/v1/finance_recurring_expense_instances' ||
        uri.path ==
            '/rest/v1/rpc/owner_pending_employee_inventory_loss_reports' ||
        uri.path == '/rest/v1/rpc/ensure_recurring_finance_expense_instances') {
      if (uri.path == '/rest/v1/finance_expenses' && failFinanceExpenses) {
        throw const SocketException('simulated finance read timeout');
      }
      return {'rows': <Map<String, dynamic>>[]};
    }
    if (uri.path == '/rest/v1/receivable_account_balances') {
      if (uri.queryParameters['select'].toString().contains('transaction_id')) {
        return {
          'rows': [
            {
              'id': 'credit-1',
              'business_id': _businessId,
              'branch_id': _branchId,
              'transaction_id': 'sale-1',
              'due_date': '2026-11-28',
              'customer_name': 'Customer One',
              'customer_phone': '0712345678',
              'customer_email': 'customer@example.test',
              'branch_name': 'Main branch',
              'total_amount': 100,
              'amount_paid': 25,
              'balance_due': 75,
              'account_status': 'open',
            },
          ],
        };
      }
      if (uri.queryParameters.containsKey('due_date')) {
        if (failCreditAlerts) throw const SocketException('simulated timeout');
        return {
          'rows': [
            {
              'id': 'credit-1',
              'customer_name': 'Sample customer',
              'customer_phone': '0712345678',
              'due_date': '2026-11-26',
              'balance_due': 40,
              'account_status': 'open',
              'branch_name': 'Sample branch',
            },
          ],
        };
      }
      return {
        'rows': [
          {'balance_due': 60.5},
          {'balance_due': 39.5},
        ],
      };
    }
    if (uri.path == '/rest/v1/payments') {
      if (uri.queryParameters['select'].toString().contains('transaction_id')) {
        return {
          'rows': [
            {
              'transaction_id': 'sale-1',
              'payment_method': 'cash',
              'amount': 25,
              'status': 'confirmed',
              'payment_at': '2026-11-27T09:00:00Z',
              'reference_code': null,
              'mpesa_ref_code': null,
            },
          ],
        };
      }
      return {
        'rows': [
          {
            'payment_method': 'cash',
            'amount': 75,
            'status': 'confirmed',
            'transactions': {'branch_id': 'branch-1', 'status': 'completed'},
          },
          {
            'payment_method': 'cash',
            'amount': 25,
            'status': 'confirmed',
            'transactions': {'branch_id': 'branch-1', 'status': 'voided'},
          },
          {
            'payment_method': 'mpesa_manual',
            'amount': 30,
            'status': 'confirmed',
            'transactions': {'branch_id': 'branch-1', 'status': 'completed'},
          },
        ],
      };
    }
    if (uri.path == '/rest/v1/transaction_items') {
      return {
        'rows': [
          {
            'transaction_id': 'sale-1',
            'quantity_in_uom': 1,
            'quantity': 1,
            'unit_price_at_sale': 100,
            'line_total': 100,
            'products': {'name': 'Test product', 'sku': 'SKU-1'},
            'units_of_measure': {'name': 'piece'},
          },
        ],
      };
    }
    throw StateError('Unexpected test request: ${request.method} $uri');
  }

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    database = AppDatabase(executor: NativeDatabase.memory());
    await database.customSelect('SELECT 1').getSingle();
    vault = OfflineAccountVault(database: database);
    await vault.authorizeAccount(_owner);
    requests = [];
    requestBodies = [];
    requestStarts = [];
    financeReadRequests = [];
    failCreditAlerts = false;
    delayOwnerOverviewReads = false;
    releaseOwnerOverviewReadsTogether = false;
    ownerOverviewReadDelay = const Duration(milliseconds: 60);
    activeOwnerOverviewReads = 0;
    maxActiveOwnerOverviewReads = 0;
    ownerOverviewReadsStarted = Completer<void>();
    delayFinanceReads = false;
    failFinanceExpenses = false;
    activeFinanceReadGroup = {};
    maxFinanceReadGroup = {};
    financeReadDelay = const Duration(milliseconds: 35);

    healthServer = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    unawaited(
      healthServer.forEach((request) async {
        request.response.statusCode = HttpStatus.ok;
        await request.response.close();
      }),
    );
    testHttpClient = MockClient((request) async {
      requestStarts.add(request.url);
      if (delayOwnerOverviewReads &&
          {
            '/rest/v1/receivable_account_balances',
            '/rest/v1/payments',
          }.contains(request.url.path)) {
        activeOwnerOverviewReads++;
        if (activeOwnerOverviewReads > maxActiveOwnerOverviewReads) {
          maxActiveOwnerOverviewReads = activeOwnerOverviewReads;
        }
        try {
          if (releaseOwnerOverviewReadsTogether) {
            if (activeOwnerOverviewReads == 3 &&
                !ownerOverviewReadsStarted.isCompleted) {
              ownerOverviewReadsStarted.complete();
            }
            await ownerOverviewReadsStarted.future.timeout(
              const Duration(seconds: 2),
            );
          }
          await Future<void>.delayed(ownerOverviewReadDelay);
        } finally {
          activeOwnerOverviewReads--;
        }
      }
      final group = financeReadGroup(request.url);
      if (delayFinanceReads && group != null) {
        financeReadRequests.add(
          http.Request(request.method, request.url)..body = request.body,
        );
        final active = (activeFinanceReadGroup[group] ?? 0) + 1;
        activeFinanceReadGroup[group] = active;
        if (active > (maxFinanceReadGroup[group] ?? 0)) {
          maxFinanceReadGroup[group] = active;
        }
        try {
          if (request.url.path == '/rest/v1/finance_expenses' &&
              failFinanceExpenses) {
            throw const SocketException('simulated finance read timeout');
          }
          await Future<void>.delayed(financeReadDelay);
        } finally {
          activeFinanceReadGroup[group] = active - 1;
        }
      }
      final body = responseBody(request);
      if (request.body.isNotEmpty) {
        requestBodies.add(jsonDecode(request.body) as Map<String, dynamic>);
      }
      final rows = body['rows'];
      return http.Response(
        jsonEncode(rows ?? body),
        HttpStatus.ok,
        headers: {'content-type': 'application/json'},
        request: request,
      );
    });
    supabase = SupabaseClient(
      'http://${healthServer.address.address}:${healthServer.port}',
      'test-publishable-key',
      httpClient: testHttpClient,
    );
    final now = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    String base64UrlJson(Map<String, Object> value) =>
        base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
    final accessToken =
        '${base64UrlJson({'alg': 'HS256', 'typ': 'JWT'})}.'
        '${base64UrlJson({'sub': _userId, 'exp': now + 3600, 'iat': now, 'aud': 'authenticated'})}.'
        'dGVzdA';
    await supabase.auth.setSession(
      'test-refresh-token',
      accessToken: accessToken,
    );
  });

  tearDown(() async {
    await supabase.dispose();
    await healthServer.close(force: true);
    await database.close();
  });

  DashboardRepository repository({WebApiClient? webApiClient}) =>
      DashboardRepository(
        vault: vault,
        client: supabase,
        webApiClient: webApiClient,
        backendHealthCheck: BackendHealthCheck(
          supabaseUrl:
              'http://${healthServer.address.address}:${healthServer.port}',
          publishableKey: 'test-publishable-key',
        ),
      );

  Future<Map<String, dynamic>> deleteAccount(
    DashboardRepository repository,
    RetivoxUser user,
  ) => repository.deleteOwnerAccount(
    user: user,
    password: 'fixture-password',
    requestId: 'fixture-request',
    reasonCode: 'prefer_not_to_say',
  );

  if (DashboardRepository.accountLifecycleEnabled) {
    test('eligible owner uses the secured closure endpoint', () async {
      final api = _LifecycleApi();
      final result = await deleteAccount(repository(webApiClient: api), _owner);
      expect(result['operationId'], 'test-operation');
      expect(api.path, '/api/account-lifecycle');
      expect(api.payload, containsPair('action', 'delete_owner'));
      expect(api.payload, containsPair('confirmation', 'DELETE'));
      expect(api.payload, containsPair('acknowledged', true));
    });

    test('staff cannot submit an owner closure request', () async {
      final api = _LifecycleApi();
      await expectLater(
        deleteAccount(repository(webApiClient: api), _employee),
        throwsA(
          isA<DashboardRepositoryException>().having(
            (error) => error.message,
            'message',
            contains('your role'),
          ),
        ),
      );
      expect(api.payload, isNull);
    });

    test('missing lifecycle endpoint configuration is explicit', () async {
      await expectLater(
        deleteAccount(repository(), _owner),
        throwsA(
          isA<DashboardRepositoryException>().having(
            (error) => error.message,
            'message',
            contains('not configured'),
          ),
        ),
      );
    });
  } else {
    test('disabled lifecycle build reports its configuration', () async {
      await expectLater(
        deleteAccount(repository(), _owner),
        throwsA(
          isA<DashboardRepositoryException>().having(
            (error) => error.message,
            'message',
            contains('build’s configuration'),
          ),
        ),
      );
    });
  }

  List<Future<dynamic>> ownerOverviewReadRequests() {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final dueThrough = today.add(const Duration(days: 2));
    final localNow = DateTime.now();
    final todayStart = DateTime(
      localNow.year,
      localNow.month,
      localNow.day,
    ).toUtc().toIso8601String();
    return [
      supabase
          .from('receivable_account_balances')
          .select('balance_due')
          .eq('business_id', _owner.businessId)
          .gt('balance_due', 0),
      supabase
          .from('receivable_account_balances')
          .select(
            'id, customer_name, customer_phone, due_date, balance_due, account_status, branch_name',
          )
          .eq('business_id', _owner.businessId)
          .gt('balance_due', 0)
          .lte('due_date', dueThrough.toIso8601String().substring(0, 10))
          .order('due_date')
          .range(0, 99),
      supabase
          .from('payments')
          .select(
            'payment_method, amount, status, transactions!inner(branch_id, status)',
          )
          .eq('business_id', _owner.businessId)
          .gte('payment_at', todayStart)
          .neq('status', 'rejected'),
    ];
  }

  test(
    'owner overview keeps its query scope and assembles all three summaries',
    () async {
      final snapshot = await repository().loadOverview(_owner);

      expect(snapshot.isCached, isFalse);
      expect(snapshot.totalLent, 100);
      expect(snapshot.creditDueAlerts, hasLength(1));
      expect(snapshot.paymentMethodsToday, {'cash': 75, 'mpesa_manual': 30});

      final overviewRequest = requests.singleWhere(
        (uri) => uri.path.endsWith('/rpc/desktop_overview_detailed'),
      );
      expect(overviewRequest.path, endsWith('/rpc/desktop_overview_detailed'));
      expect(
        requests.where((uri) => uri.path.startsWith('/rest/v1/')),
        hasLength(4),
      );
      expect(
        requestBodies.any((body) => body['business_id'] == _businessId),
        isTrue,
      );
      final receivableRequests = requests
          .where((uri) => uri.path.endsWith('/receivable_account_balances'))
          .toList();
      expect(receivableRequests, hasLength(2));
      for (final uri in receivableRequests) {
        expect(uri.queryParameters['business_id'], 'eq.$_businessId');
        expect(uri.queryParameters['balance_due'], 'gt.0');
      }
      expect(
        receivableRequests.any(
          (uri) => uri.queryParameters.containsKey('due_date'),
        ),
        isTrue,
      );
      final dueRequest = receivableRequests.singleWhere(
        (uri) => uri.queryParameters.containsKey('due_date'),
      );
      expect(dueRequest.queryParameters['due_date'], startsWith('lte.'));
      expect(dueRequest.queryParameters['order'], 'due_date.desc.nullslast');
      final paymentsRequest = requests.singleWhere(
        (uri) => uri.path.endsWith('/payments'),
      );
      expect(paymentsRequest.queryParameters['business_id'], 'eq.$_businessId');
      expect(paymentsRequest.queryParameters['status'], 'neq.rejected');
      expect(paymentsRequest.queryParameters['payment_at'], startsWith('gte.'));
    },
  );

  test(
    'non-owner overview does not issue owner-only enrichment reads',
    () async {
      await repository().loadOverview(_employee);

      expect(
        requests.where((uri) => uri.path.startsWith('/rest/v1/')),
        hasLength(1),
      );
      expect(
        requests.singleWhere(
          (uri) => uri.path.endsWith('/rpc/desktop_overview_detailed'),
        ),
        isNotNull,
      );
    },
  );

  test(
    'starts all owner overview enrichment reads before awaiting any result',
    () async {
      delayOwnerOverviewReads = true;

      final snapshot = await repository().loadOverview(_owner);

      expect(snapshot.totalLent, 100);
      expect(maxActiveOwnerOverviewReads, 3);
    },
  );

  test('measures serial versus concurrent owner-read latency with fixed mock delay', () async {
    delayOwnerOverviewReads = true;
    const sampleCount = 4;
    final serialTimes = <int>[];
    for (var sample = 0; sample < sampleCount; sample++) {
      activeOwnerOverviewReads = 0;
      maxActiveOwnerOverviewReads = 0;
      requests.clear();
      final stopwatch = Stopwatch()..start();
      for (final request in ownerOverviewReadRequests()) {
        await request;
      }
      serialTimes.add(stopwatch.elapsedMilliseconds);
      expect(requests, hasLength(3));
    }

    releaseOwnerOverviewReadsTogether = true;
    final parallelTimes = <int>[];
    for (var sample = 0; sample < sampleCount; sample++) {
      activeOwnerOverviewReads = 0;
      maxActiveOwnerOverviewReads = 0;
      ownerOverviewReadsStarted = Completer<void>();
      requests.clear();
      final stopwatch = Stopwatch()..start();
      await Future.wait<dynamic>(ownerOverviewReadRequests());
      parallelTimes.add(stopwatch.elapsedMilliseconds);
      expect(requests, hasLength(3));
      expect(maxActiveOwnerOverviewReads, 3);
    }
    final serialMean =
        serialTimes.reduce((sum, elapsed) => sum + elapsed) / sampleCount;
    final parallelMean =
        parallelTimes.reduce((sum, elapsed) => sum + elapsed) / sampleCount;
    // This is a controlled local mock measurement, not production latency.
    // ignore: avoid_print
    print(
      'Owner overview enrichment mock: serial ${serialMean.toStringAsFixed(1)} ms; '
      'parallel ${parallelMean.toStringAsFixed(1)} ms; 3 requests in each case.',
    );
    expect(parallelMean, lessThan(serialMean));
  });

  test('owner overview falls back to its last complete cached snapshot on read failure', () async {
    final repo = repository();
    final online = await repo.loadOverview(_owner);
    failCreditAlerts = true;

    final result = await repo.loadOverview(_owner);

    expect(result.isCached, isTrue);
    expect(result.totalLent, online.totalLent);
    expect(result.creditDueAlerts, online.creditDueAlerts);
    expect(result.paymentMethodsToday, online.paymentMethodsToday);
  });

  test('finance reads overlap only within their dependency stages', () async {
    delayFinanceReads = true;

    final snapshot = await repository().loadFinance(
      _owner,
      period: 'today',
      branchId: _branchId,
    );

    expect(snapshot.isCached, isFalse);
    expect(maxFinanceReadGroup, {'core': 4, 'finance': 5, 'credit': 2});
    expect(financeReadRequests, hasLength(11));
    expect(
      requests.where((uri) => uri.path.startsWith('/rest/v1/')),
      hasLength(13),
    );
    final branchIndex = requestStarts.indexWhere(
      (uri) => uri.path == '/rest/v1/branches',
    );
    final coreIndices = requestStarts
        .asMap()
        .entries
        .where((entry) => financeReadGroup(entry.value) == 'core')
        .map((entry) => entry.key);
    expect(coreIndices.every((index) => index > branchIndex), isTrue);

    final ensureIndex = requestStarts.indexWhere(
      (uri) => uri.path.endsWith('/ensure_recurring_finance_expense_instances'),
    );
    final instancesIndex = requestStarts.indexWhere(
      (uri) => uri.path.endsWith('/finance_recurring_expense_instances'),
    );
    expect(ensureIndex, greaterThan(-1));
    expect(instancesIndex, greaterThan(ensureIndex));
    expect(
      ensureIndex,
      greaterThan(
        coreIndices.reduce((left, right) => left > right ? left : right),
      ),
    );
    final financeIndices = requestStarts
        .asMap()
        .entries
        .where((entry) => financeReadGroup(entry.value) == 'finance')
        .map((entry) => entry.key);
    final creditIndices = requestStarts
        .asMap()
        .entries
        .where((entry) => financeReadGroup(entry.value) == 'credit')
        .map((entry) => entry.key);
    expect(
      creditIndices.every(
        (index) =>
            index >
            financeIndices.reduce((left, right) => left > right ? left : right),
      ),
      isTrue,
    );

    final branchScopedReads = requests.where(
      (uri) =>
          uri.queryParameters.containsKey('branch_id') ||
          uri.queryParameters.containsKey('transactions.branch_id'),
    );
    expect(branchScopedReads, isNotEmpty);
    for (final uri in branchScopedReads) {
      expect(uri.queryParameters['business_id'], 'eq.$_businessId');
      expect(
        uri.queryParameters['branch_id'] ??
            uri.queryParameters['transactions.branch_id'],
        'eq.$_branchId',
      );
    }
    final transactionRequest = requests.singleWhere(
      (uri) => uri.path == '/rest/v1/transactions',
    );
    expect(
      transactionRequest.queryParameters['select'],
      contains('transaction_items('),
    );
    expect(transactionRequest.queryParameters['status'], 'eq.verified');
    final paymentSummaryRequest = requests.singleWhere(
      (uri) =>
          uri.path == '/rest/v1/payments' &&
          !uri.queryParameters['select'].toString().contains('transaction_id'),
    );
    expect(paymentSummaryRequest.queryParameters['status'], 'neq.rejected');
    final summary = snapshot.rows.single;
    expect(summary['total_lent'], 75);
    expect(summary['payment_methods'], {'cash': 75, 'mpesa_manual': 30});
    final accounts = summary['receivable_accounts'] as List;
    expect(accounts, hasLength(1));
    expect((accounts.single as Map)['items'], hasLength(1));
    expect((accounts.single as Map)['payments'], hasLength(1));
  });

  test('finance rejects non-owners before issuing scoped reads', () async {
    await expectLater(
      repository().loadFinance(_employee, period: 'today', branchId: _branchId),
      throwsA(isA<DashboardRepositoryException>()),
    );
    expect(requests.where((uri) => uri.path.startsWith('/rest/v1/')), isEmpty);
  });

  test('marking one notification read dismisses it and removes it from the account cache', () async {
    const notificationId = '44444444-4444-4444-8444-444444444444';
    await vault.cacheValue(_owner, 'dashboard:notifications', [
      {'id': notificationId, 'is_read': false, 'dismissed_at': null},
      {
        'id': '55555555-5555-4555-8555-555555555555',
        'is_read': false,
        'dismissed_at': null,
      },
    ]);

    await repository().markNotificationRead(_owner, notificationId);

    final update = requests.singleWhere(
      (uri) => uri.path == '/rest/v1/notifications',
    );
    expect(update.queryParameters['id'], 'eq.$notificationId');
    expect(update.queryParameters['recipient_id'], 'eq.${_owner.id}');
    expect(update.queryParameters['business_id'], 'eq.${_owner.businessId}');
    expect(requestBodies.single['is_read'], isTrue);
    expect(
      DateTime.tryParse(requestBodies.single['dismissed_at'] as String),
      isNotNull,
    );
    final cached = await vault.readCachedValue<List<dynamic>>(
      _owner,
      'dashboard:notifications',
    );
    expect(cached?.map((row) => (row as Map)['id']), [
      '55555555-5555-4555-8555-555555555555',
    ]);
  });

  test(
    'clear all dismisses active notifications and clears their cached list',
    () async {
      await vault.cacheValue(_owner, 'dashboard:notifications', [
        {
          'id': '44444444-4444-4444-8444-444444444444',
          'is_read': false,
          'dismissed_at': null,
        },
        {
          'id': '55555555-5555-4555-8555-555555555555',
          'is_read': true,
          'dismissed_at': null,
        },
      ]);

      await repository().markAllNotificationsRead(_owner);

      final update = requests.singleWhere(
        (uri) => uri.path == '/rest/v1/notifications',
      );
      expect(update.queryParameters['recipient_id'], 'eq.${_owner.id}');
      expect(update.queryParameters['business_id'], 'eq.${_owner.businessId}');
      expect(update.queryParameters['dismissed_at'], 'is.null');
      expect(update.queryParameters.containsKey('is_read'), isFalse);
      expect(requestBodies.single['is_read'], isTrue);
      expect(
        DateTime.tryParse(requestBodies.single['dismissed_at'] as String),
        isNotNull,
      );
      expect(
        await vault.readCachedValue<List<dynamic>>(
          _owner,
          'dashboard:notifications',
        ),
        isEmpty,
      );
    },
  );

  test(
    'finance read failure falls back to the previous complete snapshot',
    () async {
      final repo = repository();
      final online = await repo.loadFinance(
        _owner,
        period: 'today',
        branchId: _branchId,
      );
      final previousSummary = Map<String, dynamic>.from(online.rows.single);
      failFinanceExpenses = true;

      final fallback = await repo.loadFinance(
        _owner,
        period: 'today',
        branchId: _branchId,
      );

      expect(fallback.isCached, isTrue);
      expect(fallback.rows, [previousSummary]);
      final cached = await vault.readCachedValue<List<dynamic>>(
        _owner,
        'dashboard:finance:today:$_branchId',
      );
      expect(cached, [previousSummary]);
    },
  );

  test(
    'finance controlled mock latency improves without adding requests',
    () async {
      delayFinanceReads = true;
      final stopwatch = Stopwatch()..start();
      await repository().loadFinance(
        _owner,
        period: 'today',
        branchId: _branchId,
      );
      final concurrentElapsed = stopwatch.elapsedMilliseconds;
      final concurrentCount = financeReadRequests.length;
      final baselineRequests = List<http.Request>.from(financeReadRequests);
      expect(concurrentCount, 11);

      requests.clear();
      stopwatch
        ..reset()
        ..start();
      for (final request in baselineRequests) {
        await testHttpClient.send(
          http.Request(request.method, request.url)..body = request.body,
        );
      }
      final serialElapsed = stopwatch.elapsedMilliseconds;
      final serialCount = requests
          .where((uri) => financeReadGroup(uri) != null)
          .length;
      expect(serialCount, concurrentCount);
      // This controlled in-memory transport measures only the same 11 requests.
      // ignore: avoid_print
      print(
        'Finance read mock: serial $serialElapsed ms; '
        'staged concurrent $concurrentElapsed ms; '
        '$concurrentCount requests in each case.',
      );
      expect(concurrentElapsed, lessThan(serialElapsed));
    },
  );
}
