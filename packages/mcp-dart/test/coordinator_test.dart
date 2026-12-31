import 'dart:async';

import 'package:chrome_bridge_mcp/chrome_bridge_mcp.dart';
import 'package:chrome_bridge_mcp/src/coordinator.dart';
import 'package:test/test.dart';

void main() {
  test('one operation at a time, in arrival order', () async {
    final c = OperationCoordinator();
    final order = <int>[];
    final gate = Completer<void>();
    final first = c.singleCall(() async {
      await gate.future;
      order.add(1);
    });
    final second = c.singleCall(() async => order.add(2));
    final third = c.singleCall(() async => order.add(3));
    await Future<void>.delayed(Duration.zero);
    expect(order, isEmpty);
    gate.complete();
    await Future.wait([first, second, third]);
    expect(order, [1, 2, 3]);
  });

  test(
    'a session that is not kept alive expires, and the next waiter gets its turn',
    () async {
      var now = DateTime(2026);
      final c = OperationCoordinator(clock: () => now);
      final lease = await c.acquireSession(
        idleTtl: const Duration(seconds: 30),
        maxLifetime: const Duration(seconds: 60),
      );
      final waiting = c.singleCall(
        () async => 'ran',
        timeout: const Duration(seconds: 5),
      );
      now = now.add(const Duration(seconds: 31));
      expect(
        () => c.heartbeat(lease.sessionId, 'wrong'),
        throwsA(isA<SessionAuthenticationError>()),
      );
      await expectLater(
        c.sessionCall(lease.sessionId, lease.token, () async => 'late'),
        throwsA(isA<SessionNotFoundError>()),
      );
      expect(await waiting, 'ran');
    },
  );

  test('named tabs overlap, and one tab keeps its order', () async {
    final c = OperationCoordinator();
    final order = <String>[];
    Future<void> run(String name, Object tab) => c.tabCall(tab, () async {
      order.add('$name:start');
      await Future<void>.delayed(const Duration(milliseconds: 10));
      order.add('$name:end');
    });
    await Future.wait([run('a', 1), run('b', 1), run('c', 2)]);
    expect(order.indexOf('c:start'), lessThan(order.indexOf('a:end')));
    expect(order.indexOf('a:end'), lessThan(order.indexOf('b:start')));
    expect(c.busy, false);
  });

  test('named tabs run beside a session; a busy tab gives up', () async {
    final c = OperationCoordinator();
    final lease = await c.acquireSession(
      idleTtl: const Duration(seconds: 30),
      maxLifetime: const Duration(seconds: 60),
    );
    c.requireSession(lease.sessionId, lease.token);
    expect(
      () => c.requireSession('unknown', lease.token),
      throwsA(isA<SessionNotFoundError>()),
    );
    final gate = Completer<void>();
    final holder = c.tabCall(1, () => gate.future);
    const short = Duration(milliseconds: 20);
    await expectLater(
      c.tabCall(1, () async => fail('must not run'), timeout: short),
      throwsA(isA<CoordinatorBusyError>()),
    );
    expect(await c.tabCall(2, () async => 'ran', timeout: short), 'ran');
    // Closing a tab does not depend on what is stuck in it.
    final close = c.tabCall(
      1,
      () async => 'closed',
      timeout: short,
      proceedWhenBusy: true,
    );
    expect(await close, 'closed');
    final next = c.tabCall(1, () async => 'next');
    gate.complete();
    await holder;
    expect(await next, 'next');
    expect(await c.unsharedCall(() async => 'free'), 'free');
  });

  test('releasing during a call waits for the call to end', () async {
    final c = OperationCoordinator();
    final lease = await c.acquireSession(
      idleTtl: const Duration(seconds: 30),
      maxLifetime: const Duration(seconds: 60),
    );
    final gate = Completer<void>();
    final call = c.sessionCall(lease.sessionId, lease.token, () => gate.future);
    await Future<void>.delayed(Duration.zero);
    expect(c.releaseSession(lease.sessionId, lease.token), true);
    expect(c.busy, true);
    gate.complete();
    await call;
    expect(c.busy, false);
  });
}
