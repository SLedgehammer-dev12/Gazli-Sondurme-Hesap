import {
  cylinderCount,
  DEFAULT_LEAK_EXPONENT,
  hazardText,
  type CalcInput,
  type CalcResult,
  type CalcStep,
  type CylinderOption,
  type GasDef,
} from '../lib/calc';
import { co2MaterialList } from '../data/validate';
import { formatDecimal as nf } from '../lib/parse';
import type { ProjectInfo, Scenario } from '../store/useStore';
import PlanDrawing from './PlanDrawing';
import { climateText, holdTimeText, ventText, ventTitle } from './ResultDetails';
import { ResultCells, ResultHeadCells } from './ScenarioTable';
import { APP_VERSION } from '../lib/version';

export interface ReportViewProps {
  project?: ProjectInfo;
  roomName?: string;
  /** Ortak tüp grubu. */
  bank?: string;
  scenarios?: Scenario[];
  input: CalcInput;
  gas: GasDef;
  standardLabel: string;
  gasRefLabel: string;
  steps: CalcStep[];
  result: CalcResult;
  cylOptions: CylinderOption[];
  cylCount: number;
  /** Seçili tüpün gerçek dolumu. */
  cylFill?: number;
  /** Planda çizilen tüp sayısı; ortak grupta grubun tamamı. */
  bankCount?: number;
  cylSelectedLabel: string;
  generatedAt: string;
}

/**
 * Yazdırma (PDF) için A4 raporu. Ekranda gizlidir, @media print'te görünür.
 * Aynı hesap adımları ekrandakiyle paylaşılır (buildCalcSteps).
 */
export default function ReportView(props: ReportViewProps) {
  const { input, gas, standardLabel, gasRefLabel, steps, result, cylOptions, cylCount, cylSelectedLabel, generatedAt } =
    props;
  const needed = gas.category === 'inert' ? (result.agentM3 ?? 0) : (result.agentKg ?? 0);
  const fillOf = (c: CylinderOption) => (c.label === cylSelectedLabel && props.cylFill) || c.capacity;
  const voidText =
    [
      input.floorVoid
        ? `döşeme ${nf(input.floorVoid.heightM)} m (${input.floorVoid.protected ? 'korumalı' : 'korumasız'})`
        : null,
      input.ceilingVoid
        ? `tavan ${nf(input.ceilingVoid.heightM)} m (${input.ceilingVoid.protected ? 'korumalı' : 'korumasız'})`
        : null,
    ]
      .filter(Boolean)
      .join(', ') || '—';

  const concentrationSource =
    input.customC !== undefined
      ? 'Elle girildi'
      : result.designVerified
        ? 'Standart değeri'
        : 'DOĞRULANMADI – üretici veya listeleme verisi gerekir';
  const material = co2MaterialList.find((m) => m.id === input.co2Material);

  const rows: [string, string][] = [
    ['Standart', `${standardLabel} (${gasRefLabel})`],
    ['Söndürme gazı', gas.name],
    ['Konsantrasyon kaynağı', concentrationSource],
    ['Tehlike sınıfı', hazardText(input)],
    [
      'Mahal (L×W×H)',
      `${nf(input.L)} × ${nf(input.W)} × ${nf(input.H)} m` +
        (input.notch ? `, L biçimli (eksik köşe ${nf(input.notch.l)} × ${nf(input.notch.w)} m)` : ''),
    ],
    ['Boşluklar', voidText],
    ['Geçirimsiz hacim', `${nf(input.deductM3)} m³`],
    ['Rakım', `${nf(input.altitudeM)} m`],
    ['En düşük / en yüksek sıcaklık', `${nf(input.tempC)} / ${nf(input.maxTempC ?? input.tempC)} °C`],
    ['İnsanlı mahal', input.occupied ? 'Evet' : 'Hayır'],
    ['Sızdırmazlık / Hold-time', `${input.sealing ?? 'orta'} / ${nf(input.holdTimeMin ?? 10)} dk`],
  ];
  if (input.standard === 'NFPA2001' && input.hazard === 'A-yuzey') {
    rows.push(['Çalıştırma', input.actuation === 'manual' ? 'Yalnız elle' : 'Otomatik algılama']);
  }
  if (input.standard === 'NFPA12' && input.hazard === 'Surface') {
    rows.push(['Yanıcı malzeme', material?.label ?? 'Belirtilmedi (asgari %34)']);
  }
  if (input.energizedAbove480V) rows.push(['480 V üstü enerjili kalan ekipman', 'Var']);
  const isCo2 = gas.category === 'co2';
  if (!isCo2 && input.protectedHeightM !== undefined) {
    rows.push(['Korunan en yüksek nokta', `${nf(input.protectedHeightM)} m`]);
    rows.push([
      'Ölçülen kaçak alanı',
      input.leakAreaCm2 === undefined
        ? 'Ölçülmedi'
        : `${nf(input.leakAreaCm2)} cm² (10 Pa), n = ${nf(input.leakExponent ?? DEFAULT_LEAK_EXPONENT)}`,
    ]);
  }
  if (gas.category !== 'halocarbon' && input.enclosurePa !== undefined) {
    rows.push(['Mahalin dayanabileceği basınç', `${nf(input.enclosurePa)} Pa`]);
  }
  if (gas.category === 'inert' && input.peakFlowPct !== undefined) {
    rows.push(['En yüksek debi', `kurulu gazın saniyede %${nf(input.peakFlowPct)} kadarı`]);
  }
  if (props.bank) rows.push(['Tüp grubu', `Ortak grup ${props.bank} (yön vanalı)`]);
  if (isCo2 && (input.openingAreaM2 ?? 0) > 0) {
    rows.push([
      'Kapatılamayan açıklık',
      `${nf(input.openingAreaM2!)} m² (taban kotu ${nf(input.openingHeightM ?? 0)} m)`,
    ]);
  }
  if (isCo2 && (input.ventAirflowM3Min ?? 0) > 0) {
    rows.push(['Kapatılamayan havalandırma', `${nf(input.ventAirflowM3Min!)} m³/dk`]);
  }

  const { project, scenarios = [] } = props;
  const projectRows = (
    [
      ['Proje', project?.name],
      ['Müşteri / tesis', project?.client],
      ['Mahal', props.roomName],
      ['Hazırlayan', project?.preparedBy],
      ['Revizyon', project?.revision],
    ] as const
  ).filter(([, v]) => v);

  return (
    <div className="report">
      <header className="report-head">
        <h1>Gazlı Söndürme Hesap Raporu</h1>
        <p>
          Toplam taşkın (total flooding) ön hesabı · v{APP_VERSION} · {generatedAt}
        </p>
      </header>

      {projectRows.length > 0 && (
        <table className="report-table report-project">
          <tbody>
            {projectRows.map(([k, v]) => (
              <tr key={k}>
                <th>{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <section>
        <h2>1 · Girdiler</h2>
        <table className="report-table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th>{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>2 · Hesap Adımları</h2>
        <ol className="report-steps">
          {steps.map((s) => (
            <li key={s.no}>
              <b>{s.title}</b>
              <br />
              <code>{s.detail}</code>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>3 · Sonuç</h2>
        <table className="report-table">
          <tbody>
            <tr>
              <th>Net hacim</th>
              <td>{nf(result.vNet)} m³</td>
            </tr>
            <tr>
              <th>Tasarım konsantrasyonu</th>
              <td>%{nf(result.designC)}</td>
            </tr>
            {(result.compensationKg ?? 0) > 0 && (
              <>
                <tr>
                  <th>Temel miktar (telafi hariç)</th>
                  <td>{nf(result.baseAgentKg!)} kg</td>
                </tr>
                <tr>
                  <th>Telafi (açıklık + havalandırma)</th>
                  <td>
                    {nf(result.openingCompKg!)} + {nf(result.ventCompKg!)} = {nf(result.compensationKg!)} kg
                  </td>
                </tr>
              </>
            )}
            <tr>
              <th>Gerekli gaz</th>
              <td>
                {gas.category === 'inert'
                  ? `${nf(result.agentM3!)} m³ (≈ ${nf(result.agentKg!)} kg)`
                  : `${nf(result.agentKg!)} kg`}
              </td>
            </tr>
            {result.achieved && (
              <>
                <tr>
                  <th>Kurulu gaz</th>
                  <td>
                    {nf(result.achieved.installed)} {gas.category === 'inert' ? 'm³' : 'kg'}
                  </td>
                </tr>
                <tr>
                  <th>Ulaşılan konsantrasyon</th>
                  <td>
                    {nf(input.tempC)} °C: %{nf(result.achieved.atMinTemp)} · {nf(result.achieved.maxTempC)} °C: %
                    {nf(result.achieved.atMaxTemp)}
                  </td>
                </tr>
              </>
            )}
            {result.o2After !== null && (
              <tr>
                <th>Deşarj sonrası O₂</th>
                <td>%{nf(result.o2After)}</td>
              </tr>
            )}
            <tr>
              <th>Deşarj süresi (şematik)</th>
              <td>{nf(result.dischargeTimeS!)} s</td>
            </tr>
            <tr>
              <th>{ventTitle(result)}</th>
              <td>{ventText(input, gas, result)}</td>
            </tr>
            {result.holdTime && (
              <tr>
                <th>Tutma süresi (ön hesap)</th>
                <td>{holdTimeText(result)}</td>
              </tr>
            )}
            {gas.category !== 'co2' && (
              <tr>
                <th>Çevre ve mevzuat</th>
                <td>{climateText(gas, result)}</td>
              </tr>
            )}
            <tr>
              <th>Seçili tüp</th>
              <td>
                {cylSelectedLabel} × {cylCount} adet
              </td>
            </tr>
          </tbody>
        </table>
        <table className="report-table">
          <thead>
            <tr>
              <th>Tüp</th>
              <th>Tüp başına</th>
              <th>Adet</th>
            </tr>
          </thead>
          <tbody>
            {cylOptions.map((c) => (
              <tr key={c.id}>
                <td>{c.label}</td>
                <td>
                  {nf(fillOf(c))} {c.unit}
                </td>
                <td>{cylinderCount(needed, fillOf(c))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>4 · Güvenlik ve Uyarılar</h2>
        <ul className="report-safety">
          {result.safety.messages.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      </section>

      <section className="report-plan">
        <h2>5 · Plan (şematik)</h2>
        <PlanDrawing
          input={input}
          cylId={cylOptions.find((c) => c.label === cylSelectedLabel)?.id ?? ''}
          bankCount={props.bankCount ?? cylCount}
        />
      </section>

      {scenarios.length > 0 && (
        <section>
          <h2>Senaryo karşılaştırması</h2>
          <table className="report-table report-compare">
            <thead>
              <tr>
                <th>Senaryo</th>
                <ResultHeadCells />
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Bu rapordaki hesap</th>
                <ResultCells input={input} />
              </tr>
              {scenarios.map((s) => (
                <tr key={s.id}>
                  <th>{s.label}</th>
                  <ResultCells input={s.input} />
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="report-foot">
        <p>
          <b>Yasal uyarı:</b> Bu rapor ön mühendislik hesabıdır. Konsantrasyonun kaynağı girdiler tablosunda belirtilir.
          Gerçek projelendirmede satın alınmış güncel NFPA/EN/ISO standartları, üretici onaylı akış (flow calculation)
          yazılımı, sızdırmazlık (door-fan) testi, EN ISO 21805 tahliye kapağı hesabı ve yetkili mühendis onayı
          zorunludur.
        </p>
      </footer>
    </div>
  );
}
