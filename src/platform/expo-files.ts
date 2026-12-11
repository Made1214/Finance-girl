/**
 * Compartir un archivo con Expo: se escribe en la caché (el sistema puede limpiarla y no entra en
 * los respaldos, C-23) y se abre la hoja de compartir. No se borra justo después porque en Android
 * la app receptora puede leerlo más tarde; en cambio, cada exportación borra las anteriores.
 * Android no informa si la persona canceló la hoja: se trata como compartido.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { ShareTarget } from './export-service';

const EXPORT_DIR = 'finance-girl-exports';

export const expoShareTarget: ShareTarget = {
  async shareFile(fileName, bytes, mimeType) {
    if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available');
    const dir = new Directory(Paths.cache, EXPORT_DIR);
    if (dir.exists) dir.delete();
    dir.create({ intermediates: true });
    const file = new File(dir, fileName);
    file.create();
    await file.write(bytes);
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle: 'Exportar datos de Finance Girl',
      UTI: 'public.zip-archive',
    });
    return 'shared';
  },
};
