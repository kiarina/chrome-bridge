import 'dart:async';

import 'package:chrome_bridge_mcp/src/errors.dart';
import 'package:chrome_bridge_mcp/src/registry.dart';
import 'package:test/test.dart';

class _Socket implements ExtensionSocket {
  final sent = <Map>[];

  @override
  void sendJson(Object message) => sent.add(message as Map);

  @override
  Future<void> close(int code, String reason) async {}
}

/// A connection whose own limit is far below the 10 seconds for a tab.
BrowserConnection _connection(_Socket socket) => BrowserConnection(
  socket,
  browserId: 'b',
  label: 'Work',
  protocolVersion: 2,
  extensionVersion: '0.7.0',
  identityStable: true,
  timeout: const Duration(milliseconds: 20),
);

/// Whether the request is still waiting well after the connection's own limit.
Future<bool> _waitsLonger(Future<Object?> request) async {
  var done = false;
  unawaited(
    request.then<void>((_) => done = true, onError: (_) => done = true),
  );
  await Future<void>.delayed(const Duration(milliseconds: 120));
  return !done;
}

void main() {
  test('an operation that may wait for a tab gets longer to answer', () async {
    const wait = {'time': 0};
    expect(
      await _waitsLonger(_connection(_Socket()).pageRequest('page.wait', wait)),
      false,
    );
    expect(
      await _waitsLonger(
        _connection(_Socket()).pageRequest('page.wait', wait, tabId: 1),
      ),
      true,
    );
    expect(
      await _waitsLonger(
        _connection(
          _Socket(),
        ).pageRequest('page.wait', {...wait, 'videoFilename': 'a.webm'}),
      ),
      true,
    );

    // On the shared target: while a named operation runs, or one that was
    // given up on may still run.
    final socket = _Socket();
    final c = _connection(socket);
    final named = c.pageRequest('page.wait', wait, tabId: 1);
    final shared = c.pageRequest('page.wait', wait);
    expect(await _waitsLonger(shared), true);
    for (final m in socket.sent) {
      c.receive({'id': m['id'], 'ok': true, 'result': null});
    }
    await Future.wait([named, shared]);
    await expectLater(
      c.pageRequest('page.wait', wait),
      throwsA(isA<ExtensionCommandError>()),
    );
    expect(await _waitsLonger(c.pageRequest('page.wait', wait)), true);
  });

  test('a busy answer is its own error', () async {
    final socket = _Socket();
    final c = _connection(socket);
    final request = c.pageRequest('page.snapshot', {}, tabId: 1);
    c.receive({
      'id': socket.sent.single['id'],
      'ok': false,
      'error': 'Busy: tab 1 is in use',
    });
    await expectLater(request, throwsA(isA<ExtensionBusyError>()));
  });
}
