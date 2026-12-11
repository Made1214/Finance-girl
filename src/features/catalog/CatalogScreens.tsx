/**
 * Catálogos: Categorías (MOV-07: crear, renombrar, archivar, V-13), Comercios (MOV-08: renombrar,
 * fusionar con confirmación, CA-MOV-08-4 ofrece fusionar al renombrar a un nombre existente) e
 * Instituciones (CTA-01: renombrar, eliminar desenlazando sus cuentas).
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  cleanName,
  NO_FILTER,
  normalizeName,
  textLength,
  type Category,
  type CategoryId,
  type CategoryKind,
  type Institution,
  type Merchant,
  type MerchantId,
} from '@/domain';
import { useDeps } from '@/features/shared/deps';
import { useOpenMovements } from '@/features/shared/navigation';
import {
  useAccounts,
  useBuckets,
  useCategories,
  useInstitutions,
  useMerchants,
} from '@/features/shared/queries';
import { useWrite } from '@/features/shared/write';
import {
  AppText,
  Banner,
  Button,
  ConfirmDialog,
  ListRow,
  Screen,
  SegmentedControl,
  Section,
  spacing,
  TextField,
} from '@/ui';

const CATEGORY_MAX = 40;
const NAME_MAX = 60;

/** Diálogo de nombre (crear o renombrar) con validación en vivo. */
function NameDialog(props: {
  visible: boolean;
  title: string;
  initial: string;
  max: number;
  validate: (clean: string) => string | null;
  onSave: (clean: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(props.initial);
  const clean = cleanName(text);
  const error =
    clean.length === 0
      ? null
      : textLength(clean) > props.max
        ? `Admite hasta ${props.max} caracteres.`
        : props.validate(clean);
  return (
    <ConfirmDialog
      visible={props.visible}
      title={props.title}
      onDismiss={props.onClose}
      actions={[
        {
          label: 'Guardar',
          disabled: clean.length === 0 || error !== null,
          onPress: () => props.onSave(clean),
        },
        { label: 'Cancelar', variant: 'ghost', onPress: props.onClose },
      ]}
    >
      <TextField
        label="Nombre"
        value={text}
        onChangeText={setText}
        maxLength={props.max + 10}
        error={error}
        autoFocus
      />
    </ConfirmDialog>
  );
}

export function CategoriesScreen() {
  const deps = useDeps();
  const write = useWrite();
  const categories = useCategories().data ?? [];
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [failed, setFailed] = useState(false);
  const live = categories.filter((c) => c.deletedAt === null && c.kind === kind);
  const active = live
    .filter((c) => c.archivedAt === null)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const archived = live.filter((c) => c.archivedAt !== null);

  const duplicate = (clean: string, self: Category | null): string | null => {
    const n = normalizeName(clean);
    const other = live.find((c) => c.normalizedName === n && c.id !== self?.id);
    return other === undefined ? null : `Ya existe la categoría ${other.name}.`;
  };
  const save = (clean: string): void => {
    const target = editing;
    setEditing(null);
    void write(['category'], async (repos) => {
      const now = deps.clock.now();
      if (target === 'new' || target === null) {
        const max = live.reduce((m, c) => Math.max(m, c.sortOrder), 0);
        await repos.categories.insert({
          id: deps.ids.uuid() as CategoryId,
          kind,
          name: clean,
          normalizedName: normalizeName(clean),
          sortOrder: max + 1,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        });
      } else {
        await repos.categories.update({
          ...target,
          name: clean,
          normalizedName: normalizeName(clean),
          updatedAt: now,
        });
      }
    }).catch(() => setFailed(true));
  };
  const setArchived = (c: Category, value: boolean): void => {
    void write(['category'], (repos) => repos.categories.setArchived(c.id, value)).catch(() =>
      setFailed(true),
    );
  };
  return (
    <Screen testID="categories-screen">
      <SegmentedControl
        label="Lista"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Gastos' },
          { value: 'income', label: 'Ingresos' },
        ]}
      />
      <Button
        label="＋ Nueva categoría"
        accessibilityLabel="Nueva categoría"
        onPress={() => setEditing('new')}
      />
      {failed ? <Banner tone="error" message="No se pudo guardar. Inténtalo de nuevo." /> : null}
      <Section title={kind === 'expense' ? 'Categorías de gasto' : 'Categorías de ingreso'}>
        {active.map((c) => (
          <View key={c.id} style={styles.row}>
            <View style={styles.flex}>
              <ListRow title={c.name} onPress={() => setEditing(c)} accessibilityHint="Renombrar" />
            </View>
            <Button
              label="Archivar"
              compact
              variant="ghost"
              accessibilityLabel={`Archivar ${c.name}`}
              onPress={() => setArchived(c, true)}
            />
          </View>
        ))}
      </Section>
      {archived.length > 0 ? (
        <Section title="Archivadas">
          {archived.map((c) => (
            <View key={c.id} style={styles.row}>
              <View style={styles.flex}>
                <ListRow title={`${c.name} (archivada)`} />
              </View>
              <Button
                label="Restaurar"
                compact
                variant="ghost"
                accessibilityLabel={`Restaurar ${c.name}`}
                onPress={() => setArchived(c, false)}
              />
            </View>
          ))}
        </Section>
      ) : null}
      {editing !== null ? (
        <NameDialog
          key={editing === 'new' ? 'new' : editing.id}
          visible
          title={editing === 'new' ? 'Nueva categoría' : `Renombrar ${editing.name}`}
          initial={editing === 'new' ? '' : editing.name}
          max={CATEGORY_MAX}
          validate={(clean) => duplicate(clean, editing === 'new' ? null : editing)}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Screen>
  );
}

type MerchantDialog =
  | { kind: 'rename'; merchant: Merchant }
  | { kind: 'mergeInto'; from: Merchant; into: Merchant | null }
  | { kind: 'confirmMerge'; from: Merchant; into: Merchant }
  | null;

export function MerchantsScreen() {
  const deps = useDeps();
  const write = useWrite();
  const open = useOpenMovements();
  const merchants = (useMerchants().data ?? []).filter((m) => m.deletedAt === null);
  const buckets = useBuckets(NO_FILTER).data ?? [];
  const [dialog, setDialog] = useState<MerchantDialog>(null);
  const [failed, setFailed] = useState(false);
  const counts = new Map<string, number>();
  for (const b of buckets) {
    if (b.merchantId !== null) counts.set(b.merchantId, (counts.get(b.merchantId) ?? 0) + b.count);
  }
  const countOf = (m: Merchant): number => counts.get(m.id) ?? 0;
  const sorted = [...merchants].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const plural = (n: number): string => `${n} ${n === 1 ? 'movimiento' : 'movimientos'}`;

  const rename = (m: Merchant, clean: string): void => {
    const existing = merchants.find(
      (x) => x.normalizedName === normalizeName(clean) && x.id !== m.id,
    );
    if (existing !== undefined) {
      // CA-MOV-08-4: en lugar de duplicar, se ofrece fusionar.
      setDialog({ kind: 'confirmMerge', from: m, into: existing });
      return;
    }
    setDialog(null);
    void write(['merchant'], (repos) =>
      repos.merchants.update({
        ...m,
        name: clean,
        normalizedName: normalizeName(clean),
        updatedAt: deps.clock.now(),
      }),
    ).catch(() => setFailed(true));
  };
  const merge = (from: MerchantId, into: MerchantId): void => {
    setDialog(null);
    void write(['merchant', 'movement'], (repos) => repos.merchants.merge(from, into)).catch(() =>
      setFailed(true),
    );
  };

  return (
    <Screen testID="merchants-screen">
      <AppText tone="muted">
        Los comercios se crean al escribirlos en un gasto. Aquí puedes corregir su nombre o fusionar
        duplicados para que el ranking no se fragmente.
      </AppText>
      {failed ? <Banner tone="error" message="No se pudo guardar. Inténtalo de nuevo." /> : null}
      {sorted.length === 0 ? <AppText tone="muted">Aún no hay comercios.</AppText> : null}
      {sorted.map((m) => (
        <View key={m.id} style={styles.row}>
          <View style={styles.flex}>
            <ListRow
              title={m.name}
              subtitle={plural(countOf(m))}
              onPress={() => open({ ...NO_FILTER, merchantIds: [m.id] })}
              accessibilityHint="Ver sus movimientos"
            />
          </View>
          <Button
            label="Renombrar"
            compact
            variant="ghost"
            accessibilityLabel={`Renombrar ${m.name}`}
            onPress={() => setDialog({ kind: 'rename', merchant: m })}
          />
          <Button
            label="Fusionar"
            compact
            variant="ghost"
            accessibilityLabel={`Fusionar ${m.name} con otro comercio`}
            disabled={merchants.length < 2}
            onPress={() => setDialog({ kind: 'mergeInto', from: m, into: null })}
          />
        </View>
      ))}
      {dialog?.kind === 'rename' ? (
        <NameDialog
          key={dialog.merchant.id}
          visible
          title={`Renombrar ${dialog.merchant.name}`}
          initial={dialog.merchant.name}
          max={NAME_MAX}
          validate={() => null}
          onSave={(clean) => rename(dialog.merchant, clean)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <ConfirmDialog
        visible={dialog?.kind === 'mergeInto'}
        title={dialog?.kind === 'mergeInto' ? `Fusionar ${dialog.from.name} en…` : 'Fusionar'}
        message="Elige el comercio que se conserva."
        onDismiss={() => setDialog(null)}
        actions={[{ label: 'Cancelar', variant: 'ghost', onPress: () => setDialog(null) }]}
      >
        {dialog?.kind === 'mergeInto'
          ? sorted
              .filter((x) => x.id !== dialog.from.id)
              .map((x) => (
                <ListRow
                  key={x.id}
                  title={x.name}
                  subtitle={plural(countOf(x))}
                  onPress={() => setDialog({ kind: 'confirmMerge', from: dialog.from, into: x })}
                />
              ))
          : null}
      </ConfirmDialog>
      <ConfirmDialog
        visible={dialog?.kind === 'confirmMerge'}
        title="Fusionar comercios"
        message={
          dialog?.kind === 'confirmMerge'
            ? `Se moverán ${plural(countOf(dialog.from))} a ${dialog.into.name}. No se puede deshacer.`
            : ''
        }
        onDismiss={() => setDialog(null)}
        actions={[
          {
            label: 'Fusionar',
            onPress: () => {
              if (dialog?.kind === 'confirmMerge') merge(dialog.from.id, dialog.into.id);
            },
          },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDialog(null) },
        ]}
      />
    </Screen>
  );
}

export function InstitutionsScreen() {
  const deps = useDeps();
  const write = useWrite();
  const institutions = (useInstitutions().data ?? []).filter((i) => i.deletedAt === null);
  const accounts = (useAccounts().data ?? []).filter((a) => a.deletedAt === null);
  const [renaming, setRenaming] = useState<Institution | null>(null);
  const [removing, setRemoving] = useState<Institution | null>(null);
  const [failed, setFailed] = useState(false);
  const linked = (i: Institution): number =>
    accounts.filter((a) => a.institutionId === i.id).length;
  return (
    <Screen testID="institutions-screen">
      <AppText tone="muted">
        Las instituciones se crean al escribirlas en una cuenta de banco o tarjeta.
      </AppText>
      {failed ? <Banner tone="error" message="No se pudo guardar. Inténtalo de nuevo." /> : null}
      {institutions.length === 0 ? <AppText tone="muted">Aún no hay instituciones.</AppText> : null}
      {institutions.map((i) => (
        <View key={i.id} style={styles.row}>
          <View style={styles.flex}>
            <ListRow
              title={i.name}
              subtitle={`${linked(i)} ${linked(i) === 1 ? 'cuenta' : 'cuentas'}`}
              onPress={() => setRenaming(i)}
              accessibilityHint="Renombrar"
            />
          </View>
          <Button
            label="Eliminar"
            compact
            variant="ghost"
            accessibilityLabel={`Eliminar ${i.name}`}
            onPress={() => setRemoving(i)}
          />
        </View>
      ))}
      {renaming !== null ? (
        <NameDialog
          key={renaming.id}
          visible
          title={`Renombrar ${renaming.name}`}
          initial={renaming.name}
          max={NAME_MAX}
          validate={(clean) =>
            institutions.some(
              (x) => x.id !== renaming.id && x.normalizedName === normalizeName(clean),
            )
              ? `Ya existe la institución ${clean}.`
              : null
          }
          onSave={(clean) => {
            const target = renaming;
            setRenaming(null);
            void write(['institution'], (repos) =>
              repos.institutions.update({
                ...target,
                name: clean,
                normalizedName: normalizeName(clean),
                updatedAt: deps.clock.now(),
              }),
            ).catch(() => setFailed(true));
          }}
          onClose={() => setRenaming(null)}
        />
      ) : null}
      <ConfirmDialog
        visible={removing !== null}
        title="Eliminar institución"
        message={
          removing === null
            ? ''
            : linked(removing) > 0
              ? `${removing.name} está en ${linked(removing)} ${linked(removing) === 1 ? 'cuenta' : 'cuentas'}. Las cuentas se conservan, sin institución.`
              : `¿Eliminar ${removing.name}?`
        }
        onDismiss={() => setRemoving(null)}
        actions={[
          {
            label: 'Eliminar',
            variant: 'danger',
            onPress: () => {
              const target = removing;
              setRemoving(null);
              if (target !== null) {
                void write(['institution', 'account'], (repos) =>
                  repos.institutions.delete(target.id),
                ).catch(() => setFailed(true));
              }
            },
          },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setRemoving(null) },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
});
