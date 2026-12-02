import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/auth/retivox_user.dart';
import '../../features/dashboard/dashboard_repository.dart';

class SupportScreen extends StatefulWidget {
  const SupportScreen({
    required this.user,
    required this.repository,
    super.key,
  });

  final RetivoxUser user;
  final DashboardRepository repository;

  @override
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  final _subject = TextEditingController();
  final _message = TextEditingController();
  String _category = 'general';
  Map<String, dynamic> _contacts = const {};
  List<Map<String, dynamic>> _tickets = const [];
  bool _loading = true;
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final contacts = await widget.repository.loadPublicSupportContacts(
        widget.user,
      );
      final client = widget.repository.client;
      var tickets = <Map<String, dynamic>>[];
      if (client != null && client.auth.currentSession != null) {
        final raw = await client
            .from('customer_support_tickets')
            .select('id,subject,category,status,priority,created_at,updated_at')
            .eq('requester_id', widget.user.id)
            .order('updated_at', ascending: false)
            .limit(20);
        tickets = raw
            .whereType<Map>()
            .map((item) => Map<String, dynamic>.from(item))
            .toList();
      }
      if (!mounted) return;
      setState(() {
        _contacts = contacts;
        _tickets = tickets;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString();
      });
    }
  }

  Future<void> _submit() async {
    final subject = _subject.text.trim();
    final message = _message.text.trim();
    if (subject.length < 3 || message.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Add a subject and describe your request.')),
      );
      return;
    }
    final api = widget.repository.webApiClient;
    if (api == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Support requests need an internet connection.')),
      );
      return;
    }
    setState(() => _sending = true);
    try {
      await api.post('/api/desktop/support', {
        'subject': subject,
        'category': _category,
        'message': message,
      });
      _subject.clear();
      _message.clear();
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Support request submitted.')),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not submit request: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isCached = _contacts['isCached'] == true;
    final actions = <({String key, String label, String value, IconData icon})>[
      if (_contacts['support_phone'] is String &&
          (_contacts['support_phone'] as String).isNotEmpty)
        (key: 'support_phone', label: 'Call support', value: _contacts['support_phone'] as String, icon: Icons.call_outlined),
      if (_contacts['support_email'] is String &&
          (_contacts['support_email'] as String).isNotEmpty)
        (key: 'support_email', label: 'Email support', value: _contacts['support_email'] as String, icon: Icons.email_outlined),
      if (_contacts['support_whatsapp'] is String &&
          (_contacts['support_whatsapp'] as String).isNotEmpty)
        (key: 'support_whatsapp', label: 'WhatsApp', value: _contacts['support_whatsapp'] as String, icon: Icons.chat_outlined),
      if (_contacts['support_website'] is String &&
          (_contacts['support_website'] as String).isNotEmpty)
        (key: 'support_website', label: 'Support website', value: _contacts['support_website'] as String, icon: Icons.open_in_new),
    ];

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Help & Support', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 4),
            Text('Contact Retivox or follow your support requests.', style: Theme.of(context).textTheme.bodyMedium),
            const SizedBox(height: 16),
            Card(child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [const Icon(Icons.support_agent_outlined), const SizedBox(width: 8), Text('Contact Retivox', style: Theme.of(context).textTheme.titleMedium)]),
                if (_loading) const Padding(padding: EdgeInsets.only(top: 14), child: LinearProgressIndicator()),
                if (isCached) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Showing the last saved public contacts.')),
                if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Live contacts unavailable. ${_contacts.isNotEmpty ? 'Saved contacts remain available.' : 'Try again when online.'}')),
                if ((_contacts['support_availability_message'] as String? ?? '').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_contacts['support_availability_message'] as String)),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, children: actions.expand((item) => [
                  OutlinedButton.icon(
                    onPressed: () => _openContact(item.key, item.value),
                    icon: Icon(item.icon, size: 17), label: Text(item.label),
                  ),
                  IconButton(
                    tooltip: 'Copy ${item.label.toLowerCase()}',
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: item.value));
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('${item.label} copied.')),
                        );
                      }
                    },
                    icon: const Icon(Icons.copy_outlined, size: 17),
                  ),
                ]).toList()),
                if (actions.isEmpty && !_loading) const Padding(padding: EdgeInsets.only(top: 6), child: Text('No public contact channels are currently configured.')),
                if ((_contacts['support_hours'] as String? ?? '').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Hours: ${_contacts['support_hours']}')),
                if ((_contacts['support_address'] as String? ?? '').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 5), child: Text('Address: ${_contacts['support_address']}')),
                if ((_contacts['support_instructions'] as String? ?? '').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_contacts['support_instructions'] as String)),
              ]),
            )),
            const SizedBox(height: 12),
            Card(child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Submit a support request', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 12),
                TextField(controller: _subject, maxLength: 150, decoration: const InputDecoration(labelText: 'Subject')),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: _category,
                  decoration: const InputDecoration(labelText: 'Category'),
                  items: const [
                    DropdownMenuItem(value: 'technical', child: Text('Technical issue')),
                    DropdownMenuItem(value: 'account_subscription', child: Text('Account and subscription')),
                    DropdownMenuItem(value: 'payment', child: Text('Payment issue')),
                    DropdownMenuItem(value: 'mpesa_configuration', child: Text('M-Pesa configuration')),
                    DropdownMenuItem(value: 'feature_request', child: Text('Feature request')),
                    DropdownMenuItem(value: 'general', child: Text('General enquiry')),
                  ], onChanged: (value) { if (value != null) setState(() => _category = value); },
                ),
                const SizedBox(height: 8),
                TextField(controller: _message, maxLength: 10000, minLines: 3, maxLines: 6, decoration: const InputDecoration(labelText: 'Description', hintText: 'Do not include passwords, PINs, OTPs, or API credentials.')),
                const SizedBox(height: 10),
                FilledButton.icon(onPressed: _sending ? null : _submit, icon: const Icon(Icons.send_outlined), label: Text(_sending ? 'Sending…' : 'Send request')),
              ]),
            )),
            const SizedBox(height: 12),
            Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Your recent requests', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              if (_tickets.isEmpty) const Text('No support requests submitted.'),
              ..._tickets.map((ticket) => ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.chat_bubble_outline),
                title: Text(ticket['subject']?.toString() ?? 'Support request'),
                subtitle: Text('${(ticket['category'] ?? '').toString().replaceAll('_', ' ')} · ${(ticket['status'] ?? '').toString().replaceAll('_', ' ')}'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => _showTicket(ticket),
              )),
            ]))),
          ],
        ),
      ),
    );
  }

  Future<void> _openContact(String key, String value) async {
    final uri = switch (key) {
      'support_phone' => Uri(scheme: 'tel', path: value),
      'support_email' => Uri(scheme: 'mailto', path: value),
      'support_whatsapp' => Uri.parse('https://wa.me/${value.replaceAll(RegExp(r'\D'), '')}'),
      _ => Uri.tryParse(value),
    };
    if (uri == null || !await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      await Clipboard.setData(ClipboardData(text: value));
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not open that app. Contact details copied.')));
    }
  }

  Future<void> _showTicket(Map<String, dynamic> ticket) async {
    final client = widget.repository.client;
    if (client == null) return;
    final rows = await client.from('customer_support_messages').select('author_type,is_internal,body,created_at').eq('ticket_id', ticket['id']).eq('is_internal', false).order('created_at');
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    final reply = TextEditingController();
    try {
      await showDialog<void>(context: context, builder: (dialogContext) {
        var busy = false;
        return StatefulBuilder(builder: (context, setDialogState) => AlertDialog(
          title: Text(ticket['subject']?.toString() ?? 'Support request'),
          content: SizedBox(width: 560, child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text('Status: ${(ticket['status'] ?? '').toString().replaceAll('_', ' ')}'),
            const SizedBox(height: 12),
            ...rows.whereType<Map>().map((row) => Padding(padding: const EdgeInsets.only(bottom: 12), child: Text('${row['author_type'] == 'platform' ? 'Retivox support' : 'You'}\n${row['body']}'))),
            const SizedBox(height: 8),
            TextField(controller: reply, minLines: 2, maxLines: 4, maxLength: 10000, decoration: const InputDecoration(labelText: 'Reply to support')),
          ]))),
          actions: [
            TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Close')),
            FilledButton(onPressed: busy ? null : () async {
              final message = reply.text.trim();
              if (message.isEmpty) return;
              final api = widget.repository.webApiClient;
              if (api == null) return;
              setDialogState(() => busy = true);
              try {
                await api.post('/api/desktop/support/reply', {'ticketId': ticket['id'], 'message': message});
                if (dialogContext.mounted) Navigator.pop(dialogContext);
                await _load();
                if (mounted) messenger.showSnackBar(const SnackBar(content: Text('Support reply sent.')));
              } catch (error) {
                if (mounted) messenger.showSnackBar(SnackBar(content: Text('Could not send reply: $error')));
                if (dialogContext.mounted) setDialogState(() => busy = false);
              }
            }, child: Text(busy ? 'Sending…' : 'Send reply')),
          ],
        ));
      });
    } finally {
      reply.dispose();
    }
  }
}
