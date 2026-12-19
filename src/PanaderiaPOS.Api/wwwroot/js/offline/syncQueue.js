import { abrirTurnoCaja } from '../api/cajaApi.js?v=123';
import { createCliente } from '../api/clientesApi.js?v=123';
import { sqliteClient } from './sqliteClient.js?v=123';

export class SyncQueue {
  async enqueue(entityType, entityLocalId, operation, payload) {
    const db = await sqliteClient.ensureDb();
    const entry = {
      entityType,
      entityLocalId,
      operation,
      payloadJson: JSON.stringify(payload),
      createdAt: new Date().toISOString(),
      attempts: 0
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readwrite');
      tx.objectStore('syncOutbox').add(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return entry;
  }

  async listPending() {
    const db = await sqliteClient.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readonly');
      const req = tx.objectStore('syncOutbox').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async removeEntry(id) {
    const db = await sqliteClient.ensureDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readwrite');
      tx.objectStore('syncOutbox').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async flushPendingFolios(createFolioFn) {
    if (!navigator.onLine) return { synced: 0 };
    const priorityOf = (entry) => {
      if (entry.entityType === 'TurnoCaja') return 0;
      if (entry.entityType === 'Cliente') return 1;
      if (entry.entityType === 'Folio') return 2;
      return 3;
    };
    const entries = (await this.listPending()).sort((a, b) => {
      const pa = priorityOf(a);
      const pb = priorityOf(b);
      if (pa !== pb) return pa - pb;
      return Number(a.id || 0) - Number(b.id || 0);
    });
    let synced = 0;

    for (const entry of entries) {
      if (entry.entityType === 'TurnoCaja' && (entry.operation === 'OPEN' || entry.operation === 'POST')) {
        try {
          const payload = JSON.parse(entry.payloadJson);
          const res = await abrirTurnoCaja(payload);
          if (res?.turno) {
            try {
              localStorage.setItem('incontro_turno_local', JSON.stringify({
                turno: res.turno,
                fecha: new Date().toISOString().slice(0, 10),
                ultimoCorteZId: res.ultimoCorteZId ?? null
              }));
            } catch {}
          }
          window.dispatchEvent(new CustomEvent('incontro:turno-sincronizado', { detail: res || null }));
          await this.removeEntry(entry.id);
          synced += 1;
        } catch (err) {
          if (err?.status === 409) {
            await this.removeEntry(entry.id);
            window.dispatchEvent(new CustomEvent('incontro:turno-sincronizado', { detail: err?.payload?.turnoActual || null }));
            synced += 1;
          }
        }
        continue;
      }

      if (entry.entityType === 'Cliente' && entry.operation === 'CREATE') {
        try {
          const payload = JSON.parse(entry.payloadJson);
          await createCliente(payload);
          await this.removeEntry(entry.id);
          synced += 1;
        } catch {
          // Keep in outbox to retry
        }
        continue;
      }

      if (entry.entityType !== 'Folio' || entry.operation !== 'CREATE') continue;
      try {
        const payload = JSON.parse(entry.payloadJson);
        const res = await createFolioFn(payload);
        const createdFolio = res?.folio;
        if (payload.clientRequestId || payload.clienteUuid) {
          await sqliteClient.saveAuditMirrorEntry({
            clientRequestId: payload.clientRequestId || payload.clienteUuid,
            fechaCreacionLocal: createdFolio?.fechaCreacion || entry.createdAt || new Date().toISOString(),
            cajera: null,
            clienteNombre: payload.clienteNombre || null,
            clienteTelefono: payload.clienteTelefono || null,
            clienteDireccion: payload.clienteDireccion || null,
            canal: payload.tipoCanal || 'Mostrador',
            metodoPago: payload.metodoPago || 'Efectivo',
            banco: payload.bancoTransferencia || null,
            subtotal: createdFolio?.subtotal ?? 0,
            anticipo: payload.anticipo ?? 0,
            efectivoRecibido: payload.efectivoRecibido ?? null,
            cambio: payload.cambio ?? null,
            notas: payload.notas || null,
            detalles: (payload.detalles || []).map((d) => ({
              productoId: d.productoId ?? null,
              productoNombre: d.descripcionLibre || null,
              descripcionLibre: d.descripcionLibre || null,
              cantidad: d.cantidad,
              precioUnitario: d.precioUnitario
            }))
          });
        }
        await this.removeEntry(entry.id);
        await sqliteClient.deleteOfflineFolio(entry.entityLocalId);
        synced += 1;
      } catch {
        // Keep in outbox to retry on next connectivity window
      }
    }

    await sqliteClient.pruneSyncedLocalHistory(30);
    return { synced };
  }

  async pruneSyncedLocalHistory(retentionDays = 30) {
    return sqliteClient.pruneSyncedLocalHistory(retentionDays);
  }

  async getPendingCount() {
    const db = await sqliteClient.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readonly');
      const req = tx.objectStore('syncOutbox').count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
    });
  }
}

export const syncQueue = new SyncQueue();
