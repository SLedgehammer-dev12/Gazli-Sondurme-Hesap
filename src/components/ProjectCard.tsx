import type { ProjectInfo } from '../store/useStore';

const FIELDS: { key: keyof ProjectInfo; label: string }[] = [
  { key: 'name', label: 'Proje adı' },
  { key: 'client', label: 'Müşteri / tesis' },
  { key: 'preparedBy', label: 'Hazırlayan' },
  { key: 'revision', label: 'Revizyon' },
];

/** Rapor başlığında yazan proje bilgisi; hesaba girmez. */
export default function ProjectCard({
  project,
  setProject,
}: {
  project: ProjectInfo;
  setProject: (p: Partial<ProjectInfo>) => void;
}) {
  return (
    <details className="card project">
      <summary>
        Proje <span className="muted">{project.name || 'rapor için bilgi ekleyin'}</span>
      </summary>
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
    </details>
  );
}
