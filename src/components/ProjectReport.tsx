import { bankCountFor } from '../lib/banks';
import { evaluate } from '../lib/evaluate';
import type { ProjectInfo, Room, Scenario } from '../store/useStore';
import { gasRef, STANDARDS } from './GasCard';
import ProjectSummary from './ProjectSummary';
import ReportView from './ReportView';
import { calcSteps } from './ResultDetails';

interface Props {
  project: ProjectInfo;
  rooms: Room[];
  activeRoom: number;
  scenarios: Scenario[];
  reserve: number;
  /** Formda okunamayan alan varsa seçili mahalin sonucu yazdırılmaz. */
  activeError: string | null;
}

/** Yazdırılan belge: çok mahalli projede özet sayfası, ardından her mahalin raporu. */
export default function ProjectReport({ project, rooms, activeRoom, scenarios, reserve, activeError }: Props) {
  const generatedAt = new Date().toLocaleString('tr-TR');
  return (
    <>
      {rooms.length > 1 && (
        <div className="report">
          <h1>{project.name || 'Gazlı söndürme projesi'}: mahal özeti</h1>
          <ProjectSummary rooms={rooms} reserve={reserve} invalidRoom={activeError === null ? null : activeRoom} />
        </div>
      )}
      {rooms.map((room) => {
        const ev = evaluate(room.input);
        const active = room.id === activeRoom;
        const error = active && activeError !== null ? activeError : ev.ok ? null : ev.error;
        if (error !== null || !ev.ok) {
          return (
            <div className="report" key={room.id}>
              <h1>{room.name}</h1>
              <p>Rapor oluşturulamadı: {error}</p>
            </div>
          );
        }
        return (
          <ReportView
            key={room.id}
            project={project}
            roomName={room.name}
            bank={room.bank}
            scenarios={active ? scenarios : []}
            input={room.input}
            gas={ev.gas}
            standardLabel={STANDARDS.find((s) => s.id === room.input.standard)?.title ?? room.input.standard}
            gasRefLabel={gasRef(ev.gas, room.input.standard)}
            steps={calcSteps(room.input, ev)}
            result={ev.result}
            cylOptions={ev.options}
            cylCount={ev.count}
            cylFill={ev.fill}
            bankCount={bankCountFor(rooms, room.id, ev)}
            cylSelectedLabel={ev.cylinder.label}
            generatedAt={generatedAt}
          />
        );
      })}
    </>
  );
}
