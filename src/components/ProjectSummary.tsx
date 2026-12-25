import { projectBanks, type SharedBank } from '../lib/banks';
import { hazardText } from '../lib/calc';
import { VERDICT } from '../lib/evaluate';
import { formatDecimal } from '../lib/parse';
import { BANK_IDS, MAX_RESERVE, type BankId, type Room } from '../store/projectFile';
import { ResultCells, ResultHeadCells } from './ScenarioTable';

interface Props {
  rooms: Room[];
  reserve: number;
  /** Formunda okunamayan alan olan mahal. */
  invalidRoom: number | null;
  /** Ekranda verilir; raporda tablo salt okunurdur. */
  actions?: {
    select: (id: number) => void;
    setBank: (id: number, bank: BankId | undefined) => void;
    setReserve: (reserve: number) => void;
  };
}

const bankText = (bank: BankId | undefined) => (bank ? `Ortak grup ${bank}` : 'Kendi grubu');
const reserveText = (n: number) => (n === 0 ? 'Yok' : `Ana miktarın ${n} katı`);

function SharedBankTable({ bank }: { bank: SharedBank }) {
  return (
    <>
      <h3>
        Ortak grup {bank.id}
        {!bank.problem && `: ${bank.count} tüp`}
      </h3>
      {bank.problem ? (
        <p className="safety risk">{bank.problem} Bu grubun tüpleri toplama girmedi.</p>
      ) : (
        <div className="tablewrap">
          <table className="compare report-table">
            <thead>
              <tr>
                <th scope="col">Mahal</th>
                <th scope="col">Açılacak tüp</th>
                <th scope="col">Bütün tüpler boşalırsa C</th>
              </tr>
            </thead>
            <tbody>
              {bank.members.map((m) => (
                <tr key={m.room.id}>
                  <th scope="row">{m.room.name || 'Adsız mahal'}</th>
                  <td>
                    {m.count} / {bank.count}
                  </td>
                  <td>
                    {m.fullC === null || m.fullLevel === null ? (
                      '—'
                    ) : (
                      <>
                        %{formatDecimal(m.fullC)}{' '}
                        <span className={`chip ${m.fullLevel}`}>
                          {VERDICT[m.fullLevel].icon} {VERDICT[m.fullLevel].short}
                        </span>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Projedeki bütün mahaller, tüp grupları ve toplam tüp dökümü; ekranda ve raporda aynı içerik. */
export default function ProjectSummary({ rooms, reserve, invalidRoom, actions }: Props) {
  const { shared, totals, missing } = projectBanks(rooms, reserve, invalidRoom);
  return (
    <>
      <div className="tablewrap">
        <table className="compare report-table">
          <thead>
            <tr>
              <th scope="col">Mahal</th>
              <ResultHeadCells />
              <th scope="col">Tüp grubu</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {actions ? (
                    <button type="button" className="linklike" onClick={() => actions.select(r.id)}>
                      {r.name || 'Adsız mahal'}
                    </button>
                  ) : (
                    r.name || 'Adsız mahal'
                  )}
                  <small>
                    {r.input.gasId}, {hazardText(r.input)}
                  </small>
                </th>
                {r.id === invalidRoom ? (
                  <td colSpan={5}>Formda geçersiz giriş var; sonuç yok.</td>
                ) : (
                  <ResultCells input={r.input} />
                )}
                <td>
                  {actions ? (
                    <select
                      aria-label={`${r.name || 'Adsız mahal'} tüp grubu`}
                      value={r.bank ?? ''}
                      onChange={(e) => actions.setBank(r.id, (e.target.value || undefined) as BankId | undefined)}
                    >
                      <option value="">{bankText(undefined)}</option>
                      {BANK_IDS.map((b) => (
                        <option key={b} value={b}>
                          {bankText(b)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    bankText(r.bank)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shared.map((b) => (
        <SharedBankTable key={b.id} bank={b} />
      ))}
      {shared.length > 0 && (
        <p className="muted">
          Ortak grupta tüp sayısı, en çok tüp isteyen mahale göredir (NFPA 2001 §5.1.1.1, NFPA 12 §4.6.1, ISO 14520-1
          §6.2.1.1). Her mahalin yön vanası olmalı ve yalnız kendi tüpleri açılmalıdır; bütün tüpler küçük bir mahale
          boşalırsa son sütundaki değere çıkılır. Yangının birinden ötekine geçebileceği, aynı anda korunması gereken
          mahaller ortak gruba konmaz. Yön vanası ve boru kayıpları üretici akış hesabıyla doğrulanır.
        </p>
      )}
      <h3>Toplam tüp</h3>
      {actions ? (
        <label className="field inline">
          <span>Yedek tüp</span>
          <select value={reserve} onChange={(e) => actions.setReserve(Number(e.target.value))}>
            {Array.from({ length: MAX_RESERVE + 1 }, (_, n) => (
              <option key={n} value={n}>
                {reserveText(n)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>Yedek tüp: {reserveText(reserve)}</p>
      )}
      <div className="tablewrap">
        <table className="compare report-table">
          <thead>
            <tr>
              <th scope="col">Gaz</th>
              <th scope="col">Tüp</th>
              <th scope="col">Tüp başına</th>
              {reserve > 0 && <th scope="col">Ana</th>}
              {reserve > 0 && <th scope="col">Yedek</th>}
              <th scope="col">Adet</th>
            </tr>
          </thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.key}>
                <td>{t.ev.gas.name}</td>
                <td>{t.ev.cylinder.label}</td>
                <td>
                  {formatDecimal(t.ev.fill)} {t.ev.cylinder.unit}
                </td>
                {reserve > 0 && <td>{t.main}</td>}
                {reserve > 0 && <td>{t.reserve}</td>}
                <td>
                  <b>{t.main + t.reserve}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        {reserve > 0
          ? 'Kesintisiz koruma isteniyorsa ana ve yedek tüpler boruya kalıcı bağlanır ve kolayca değiştirilebilir (NFPA 2001 §5.1.1.3, ISO 14520-1 §6.2.1.3).'
          : 'Yedek tüp gerekip gerekmediğine yetkili makam karar verir.'}
        {missing.length > 0 && ` Toplama girmeyen mahaller: ${missing.join(', ')}.`}
      </p>
    </>
  );
}
