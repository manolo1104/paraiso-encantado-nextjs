import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRecibido, pendientesDeConfirmar, resolverFolio, textoLista, detectaConfirmacionDelEquipo } from '../recibido.js';

const rec = (folio, extra = {}) => ({ folio, status: 'PENDIENTE_PAGO', proofReceivedAt: '2026-12-01T10:00:00Z', guestName: 'Ana', depositAmount: 1500, ...extra });

test('parseRecibido: variantes sencillas', () => {
  assert.deepEqual(parseRecibido('/recibido'), { comando: 'recibido', folio: null, indice: null, forzar: false });
  assert.equal(parseRecibido('*/recibido*').comando, 'recibido');
  assert.equal(parseRecibido('​/recibido').comando, 'recibido');
  assert.equal(parseRecibido('/recibido 2').indice, 2);
  assert.equal(parseRecibido('/Recibido wa-abcd1234').folio, 'WA-ABCD1234');
  assert.equal(parseRecibido('/confirmar WA-ABCD1234 forzar').forzar, true);
  assert.equal(parseRecibido('/confirmar').comando, 'confirmar');
  assert.equal(parseRecibido('recibido'), null);
  assert.equal(parseRecibido('hola'), null);
  assert.equal(parseRecibido('/recibidos'), null);
});

test('pendientesDeConfirmar: solo con comprobante, sin confirmar, el más reciente primero', () => {
  const lista = pendientesDeConfirmar([
    rec('WA-AAAA1', { lastProofAt: '2026-12-01T09:00:00Z' }),
    rec('WA-BBBB2', { lastProofAt: '2026-12-01T11:00:00Z' }),
    rec('WA-CCCC3', { proofReceivedAt: null }),
    rec('WA-DDDD4', { status: 'RESERVADO' }),
    rec('WA-EEEE5', { paymentCheck: 'pagado_stripe' }),
  ]);
  assert.deepEqual(lista.map(r => r.folio), ['WA-BBBB2', 'WA-AAAA1']);
});

test('resolverFolio: folio escrito > citado > número > chat > único pendiente', () => {
  const pend = [rec('WA-BBBB2'), rec('WA-AAAA1')];
  assert.deepEqual(resolverFolio({ parsed: parseRecibido('/recibido WA-ZZZZ9'), pendientes: pend }), { folio: 'WA-ZZZZ9' });
  assert.deepEqual(resolverFolio({ parsed: parseRecibido('/recibido'), quotedText: '🧾 Folio WA-QQQQ7\n…', pendientes: pend }), { folio: 'WA-QQQQ7' });
  assert.deepEqual(resolverFolio({ parsed: parseRecibido('/recibido 2'), pendientes: pend }), { folio: 'WA-AAAA1' });
  assert.ok(resolverFolio({ parsed: parseRecibido('/recibido 5'), pendientes: pend }).error);
  assert.deepEqual(resolverFolio({ parsed: parseRecibido('/recibido'), chatQuote: rec('WA-CHAT1'), pendientes: pend }), { folio: 'WA-CHAT1' });
  assert.deepEqual(resolverFolio({ parsed: parseRecibido('/recibido'), pendientes: [rec('WA-SOLO1')] }), { folio: 'WA-SOLO1' });
  assert.equal(resolverFolio({ parsed: parseRecibido('/recibido'), pendientes: pend }).lista.length, 2);
  assert.ok(resolverFolio({ parsed: parseRecibido('/recibido'), pendientes: [] }).error);
});

test('textoLista: numerada y con la instrucción', () => {
  const t = textoLista([rec('WA-BBBB2', { guestName: 'Luis' }), rec('WA-AAAA1')], new Date('2026-12-01T10:30:00Z').getTime());
  assert.match(t, /\*1\.\* Luis · WA-BBBB2 · \$1,500 · hace 30 min/);
  assert.match(t, /\/recibido 2/);
});

test('detectaConfirmacionDelEquipo: confirma vs. pregunta o «aún no»', () => {
  for (const t of ['Listo Ana, tu reserva quedó confirmada 🌿', 'Recibimos tu pago, gracias!', 'Tu reservación está confirmada',
    'Te confirmamos tu reserva para el 20', 'Pago recibido ✅', 'Anticipo recibido, nos vemos el viernes', 'Ya quedó reservada tu suite']) {
    assert.equal(detectaConfirmacionDelEquipo(t), true, t);
  }
  for (const t of ['¿Ya quedó confirmada tu reserva?', 'Aún no recibimos tu transferencia', 'Hola, ¿cuántos son?',
    'Todavía no nos llega el pago', '/recibido', 'Te mando los datos para tu pago']) {
    assert.equal(detectaConfirmacionDelEquipo(t), false, t);
  }
});
