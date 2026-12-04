import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';

import '../core/database/app_database.dart';
import '../core/auth/auth_repository.dart';
import '../core/auth/retivox_user.dart';
import '../features/dashboard/dashboard_repository.dart';
import '../features/sales/sale_repository.dart';
import '../core/services/windows_update_service.dart';
import 'widgets/windows_update_dialog.dart';
import 'screens/login_screen.dart';
import 'screens/role_home_screen.dart';
import 'theme/retivox_theme.dart';

class RetivoxApp extends StatefulWidget {
  const RetivoxApp({
    required this.authRepository,
    required this.isOnlineSignInConfigured,
    required this.dashboardRepository,
    required this.saleRepository,
    required this.database,
    super.key,
  });

  final AuthRepository authRepository;
  final bool isOnlineSignInConfigured;
  final DashboardRepository dashboardRepository;
  final SaleRepository saleRepository;
  final AppDatabase database;

  @override
  State<RetivoxApp> createState() => _RetivoxAppState();
}

class _RetivoxAppState extends State<RetivoxApp> {
  // A cached profile is only a credential candidate. It must not bypass the
  // online password or explicit offline PIN form when the app starts.
  RetivoxUser? _user;
  bool _darkMode = false;
  final _navigatorKey = GlobalKey<NavigatorState>();
  WindowsUpdateService? _windowsUpdateService;
  Timer? _updateTimer;
  bool _updateDialogShowing = false;

  @override
  void initState() {
    super.initState();
    _loadAppearancePreference();
    if (Platform.isWindows) {
      _windowsUpdateService = WindowsUpdateService(database: widget.database);
      WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_checkForUpdates(manual: false)));
      _updateTimer = Timer.periodic(const Duration(hours: 24), (_) => unawaited(_checkForUpdates(manual: false)));
    }
  }

  Future<void> _loadAppearancePreference() async {
    try {
      final preference = await widget.database.readPreference('dark_mode');
      if (mounted) setState(() => _darkMode = preference == 'true');
    } catch (error, stackTrace) {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stackTrace,
          library: 'Retivox appearance settings',
          context: ErrorDescription('while loading the saved theme preference'),
        ),
      );
    }
  }

  Future<WindowsUpdateRelease?> _checkForUpdates({bool manual = true}) async {
    final service = _windowsUpdateService;
    if (service == null) return null;
    final release = await service.check(force: manual);
    if (!manual && release != null && mounted && !_updateDialogShowing) {
      final context = _navigatorKey.currentContext;
      if (context != null) {
        _updateDialogShowing = true;
        try {
          await showWindowsUpdateDialog(
            context: context,
            release: release,
            onRemindLater: service.dismiss,
          );
        } finally {
          _updateDialogShowing = false;
        }
      }
    }
    return release;
  }

  Future<void> _setDarkMode(bool enabled) async {
    await widget.database.writePreference('dark_mode', enabled.toString());
    if (mounted) setState(() => _darkMode = enabled);
  }

  @override
  void dispose() {
    _updateTimer?.cancel();
    _windowsUpdateService?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: _navigatorKey,
      title: 'Retivox',
      debugShowCheckedModeBanner: false,
      themeMode: _darkMode ? ThemeMode.dark : ThemeMode.light,
      theme: RetivoxTheme.lightTheme,
      darkTheme: RetivoxTheme.darkTheme,
      home: _user == null
          ? LoginScreen(
              repository: widget.authRepository,
              onAuthenticated: (user) => setState(() => _user = user),
            )
          : RoleHomeScreen(
              user: _user!,
              repository: widget.authRepository,
              dashboardRepository: widget.dashboardRepository,
              saleRepository: widget.saleRepository,
              darkMode: _darkMode,
              onDarkModeChanged: _setDarkMode,
              onSignedOut: () => setState(() => _user = null),
              onCheckForUpdates: () => _checkForUpdates(manual: true),
              onDismissUpdate: _windowsUpdateService?.dismiss ?? (_) async {},
            ),
    );
  }
}
