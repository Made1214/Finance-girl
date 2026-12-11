/**
 * Avisos flotantes globales (TX-01 guardado, TX-05 eliminado con "Deshacer", R-01).
 * "Deshacer" dura ~5,5 s; con lector de pantalla activo no se cierra solo y ofrece "Cerrar"
 * (A11Y-09, WCAG 2.2.1). Vive en la raíz para sobrevivir a la navegación (detalle → historial).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { TestIds } from '@/testing/testIds';
import { Toast } from '@/ui';

export const UNDO_DURATION_MS = 5500;
export const NOTICE_DURATION_MS = 3000;

interface Notice {
  readonly id: number;
  readonly message: string;
  readonly undo?: () => Promise<void>;
}

interface NoticesApi {
  /** Aviso con acción "Deshacer" (TX-05). */
  showUndo(message: string, undo: () => Promise<void>): void;
  /** Aviso informativo breve (TX-01). */
  notify(message: string): void;
}

const NoticesContext = createContext<NoticesApi>({ showUndo: () => {}, notify: () => {} });

export function useNotices(): NoticesApi {
  return useContext(NoticesContext);
}

export function NoticesProvider(props: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [screenReader, setScreenReader] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((v) => {
        if (alive) setScreenReader(v === true);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (v: boolean) =>
      setScreenReader(v),
    );
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  useEffect(() => {
    if (notice === null) return;
    if (notice.undo !== undefined && screenReader) return; // A11Y-09
    const t = setTimeout(
      () => setNotice((cur) => (cur?.id === notice.id ? null : cur)),
      notice.undo !== undefined ? UNDO_DURATION_MS : NOTICE_DURATION_MS,
    );
    return () => clearTimeout(t);
  }, [notice, screenReader]);

  const showUndo = useCallback((message: string, undo: () => Promise<void>) => {
    setNotice({ id: Date.now(), message, undo });
    AccessibilityInfo.announceForAccessibility(`${message}. Acción Deshacer disponible`);
  }, []);
  const notify = useCallback((message: string) => {
    setNotice({ id: Date.now(), message });
    AccessibilityInfo.announceForAccessibility(message);
  }, []);
  const api = useMemo(() => ({ showUndo, notify }), [showUndo, notify]);

  const undo = notice?.undo;
  return (
    <NoticesContext.Provider value={api}>
      <View style={{ flex: 1 }}>
        {props.children}
        {notice !== null ? (
          <Toast
            message={notice.message}
            actionLabel={undo !== undefined ? 'Deshacer' : undefined}
            actionTestID={TestIds.history.undo}
            onAction={
              undo !== undefined && !busy
                ? () => {
                    setBusy(true);
                    void undo()
                      .then(() => AccessibilityInfo.announceForAccessibility('Acción deshecha'))
                      .finally(() => {
                        setBusy(false);
                        setNotice(null);
                      });
                  }
                : undefined
            }
            onClose={undo !== undefined && screenReader ? () => setNotice(null) : undefined}
          />
        ) : null}
      </View>
    </NoticesContext.Provider>
  );
}
