import { useMemo, useState } from 'react';
import { useData, useSnapshot } from '../../data/dataContext';
import type { Tag } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { PlusIcon } from '../../ui/icons';
import { ColorPicker, SettingsHeader } from './parts';
import styles from './settings.module.css';

export function TagsPage() {
  const { store } = useData();
  const { tags, entries } = useSnapshot();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      if (e.deletedAt === null && e.kind === 'spent') {
        const main = e.tagIds[0];
        if (main) counts.set(main, (counts.get(main) ?? 0) + 1);
      }
    }
    return counts;
  }, [entries]);

  const sorted = [...tags].sort(
    (a, b) => Number(a.isSystem) - Number(b.isSystem) || a.sortOrder - b.sortOrder,
  );
  const active = sorted.filter((t) => !t.archived);
  const archived = sorted.filter((t) => t.archived);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the tag a name.');
    if (tags.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError(`There's already a tag called ${trimmed}.`);
    }
    await store.addTag(trimmed);
    setName('');
    setError(null);
    setAdding(false);
  }

  const row = (tag: Tag) => {
    const open = openId === tag.id;
    const count = usage.get(tag.id) ?? 0;
    return (
      <li key={tag.id}>
        <button
          type="button"
          className={styles.rowButton}
          aria-expanded={open}
          onClick={() => setOpenId(open ? null : tag.id)}
        >
          <span className={styles.tile} style={{ background: tag.color }} aria-hidden="true">
            {tag.isSystem ? '?' : tag.name.charAt(0).toUpperCase()}
          </span>
          <span className={styles.rowText}>
            <span className={styles.name}>
              <span>{tag.name}</span>
              {tag.archived ? <span className={styles.badgeMuted}>Archived</span> : null}
            </span>
            <span className={styles.sub}>
              {tag.isSystem
                ? 'Used when no tag is picked. Can’t be removed.'
                : `Main tag on ${count} ${count === 1 ? 'entry' : 'entries'}`}
            </span>
          </span>
        </button>
        {open ? <EditTag tag={tag} tags={tags} onClose={() => setOpenId(null)} /> : null}
      </li>
    );
  };

  return (
    <div className={styles.page}>
      <SettingsHeader title="Tags" back="/accounts" backLabel="Back to Accounts">
        Tags say what money was spent on. When an entry has several, it counts under the first one,
        so the totals add up.
      </SettingsHeader>

      <ul className={styles.list}>{active.map(row)}</ul>

      {adding ? (
        <section className={styles.card} aria-label="New tag">
          <Field
            label="New tag name"
            placeholder="Gifts, pets, rent…"
            value={name}
            maxLength={40}
            error={error}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add();
            }}
          />
          <p className={styles.mutedSmall}>
            A color is picked automatically; you can change it after.
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              className={`${styles.wide} ${styles.compactPrimary}`}
              onClick={() => void add()}
            >
              Add tag
            </Button>
          </div>
        </section>
      ) : (
        <button type="button" className={styles.addButton} onClick={() => setAdding(true)}>
          <PlusIcon size={20} />
          New tag
        </button>
      )}

      {archived.length > 0 ? (
        <section className={styles.group} aria-label="Archived tags">
          <h2 className={styles.groupTitle}>Archived</h2>
          <ul className={styles.list}>{archived.map(row)}</ul>
        </section>
      ) : null}
    </div>
  );
}

function EditTag({ tag, tags, onClose }: { tag: Tag; tags: readonly Tag[]; onClose: () => void }) {
  const { store } = useData();
  const [name, setName] = useState(tag.name);
  const [color, setColor] = useState(tag.color);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the tag a name.');
    if (tags.some((t) => t.id !== tag.id && t.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError(`There's already a tag called ${trimmed}.`);
    }
    await store.saveTag({ ...tag, name: trimmed, color });
    onClose();
  }

  return (
    <div className={styles.edit}>
      <Field
        label="Name"
        value={name}
        maxLength={40}
        error={error}
        onChange={(e) => setName(e.target.value)}
      />
      <div>
        <p className={styles.label}>Color</p>
        <ColorPicker value={color} onChange={setColor} />
      </div>
      <div className={styles.actions}>
        {tag.isSystem ? null : !store.isTagUsed(tag.id) ? (
          <Button
            variant="secondary"
            className={styles.danger}
            onClick={() => {
              if (window.confirm(`Delete the ${tag.name} tag? No entry uses it.`)) {
                void store.deleteTag(tag.id);
                onClose();
              }
            }}
          >
            Delete
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              void store.saveTag({ ...tag, archived: !tag.archived });
              onClose();
            }}
          >
            {tag.archived ? 'Unarchive' : 'Archive'}
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button className={`${styles.wide} ${styles.compactPrimary}`} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}
