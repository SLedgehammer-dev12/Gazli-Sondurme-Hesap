import { useRef, useState } from 'react';
import { projectCsv } from '../lib/csv';
import { MAX_FILE_BYTES, projectFileName, serializeProject } from '../store/projectFile';
import { currentRooms, MAX_ROOMS, useStore, type ProjectInfo } from '../store/useStore';

const FIELDS: { key: keyof ProjectInfo; label: string }[] = [
  { key: 'name', label: 'Proje adı' },
  { key: 'client', label: 'Müşteri / tesis' },
  { key: 'preparedBy', label: 'Hazırlayan' },
  { key: 'revision', label: 'Revizyon' },
];

function download(content: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Proje bilgisi, dosyası ve mahal listesi. Bilgiler rapora yazılır, hesaba girmez. */
export default function ProjectCard({ invalidRoom }: { invalidRoom: number | null }) {
  const { project, setProject, rooms, activeRoom, addRoom, selectRoom, newProject, openProject } = useStore();
  const [infoOpen, setInfoOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const save = () => {
    const s = useStore.getState();
    const json = serializeProject({
      project: s.project,
      rooms: currentRooms(s),
      activeRoom: s.activeRoom,
      scenarios: s.scenarios,
      reserve: s.reserve,
    });
    download(json, 'application/json', projectFileName(s.project));
  };

  const saveTable = () => {
    const s = useStore.getState();
    const name = projectFileName(s.project).replace(/\.json$/, '.csv');
    download(projectCsv(currentRooms(s), invalidRoom), 'text/csv;charset=utf-8', name);
  };

  const open = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError('Dosya çok büyük; proje dosyası değil.');
      return;
    }
    setError(openProject(await file.text()));
  };

  return (
    <section className="card project" aria-label="Proje">
      <div className="projecthead">
        <h2>{project.name || 'Adsız proje'}</h2>
        <div className="btnrow">
          <button
            type="button"
            className="ghost small"
            aria-expanded={infoOpen}
            aria-controls="project-info"
            onClick={() => setInfoOpen((x) => !x)}
          >
            Bilgiler
          </button>
          <button type="button" className="ghost small" onClick={() => fileInput.current?.click()}>
            Dosya aç
          </button>
          <button type="button" className="ghost small" onClick={save}>
            Dosyaya kaydet
          </button>
          <button type="button" className="ghost small" onClick={saveTable}>
            Excel tablosu
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            aria-label="Proje dosyası"
            hidden
            onChange={(e) => {
              void open(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div id="project-info" hidden={!infoOpen}>
        <div className="row2">
          {FIELDS.map((f) => (
            <label key={f.key} className="field">
              <span>{f.label}</span>
              <input
                type="text"
                maxLength={120}
                value={project[f.key]}
                onChange={(e) => setProject({ [f.key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <button type="button" className="ghost small" onClick={newProject}>
          Yeni proje
        </button>
      </div>
      <div className="rooms" role="group" aria-label="Mahaller">
        {rooms.map((r) => (
          <button
            key={r.id}
            type="button"
            className={r.id === activeRoom ? 'small' : 'ghost small'}
            aria-pressed={r.id === activeRoom}
            onClick={() => selectRoom(r.id)}
          >
            {r.name || 'Adsız mahal'}
          </button>
        ))}
        <button type="button" className="ghost small add" onClick={addRoom} disabled={rooms.length >= MAX_ROOMS}>
          + Mahal ekle
        </button>
      </div>
    </section>
  );
}
