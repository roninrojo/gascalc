import { comparePrices, cashbackInEuros, convertCashbackInput } from '../domain/compare';
import type { Location, Preferences, Station } from '../types';
import { decimal, money, quantity } from '../utils/format';
import { ComparisonInsights } from './ComparisonInsights';
import { ComparisonSettings, readComparisonSettings } from './ComparisonSettings';
import { Icon } from './Icon';
import { Select } from './fluid/Select';

const CASHBACK_UNITS = [
  { value: 'cent', label: 'céntimos/L' },
  { value: 'eur', label: '€/L' },
] as const;

const CASHBACK_TYPES = [
  { value: 'per-liter', label: 'Por litro' },
  { value: 'percentage', label: 'Porcentaje del repostaje' },
] as const;

type ComparisonResult = ReturnType<typeof comparePrices>;

function TravelRows({ trip }: { trip?: NonNullable<ComparisonResult['travel']>['nearby'] }) {
  return <>
    <div><dt>Kilómetros adicionales recorridos</dt><dd>{trip ? `${decimal(trip.totalDistance, 2)} km` : '—'}</dd></div>
    <div><dt>Combustible consumido</dt><dd>{trip ? `${quantity(trip.fuel)} L` : '—'}</dd></div>
    <div><dt>Coste del desplazamiento</dt><dd>{trip ? money(trip.cost) : '—'}</dd></div>
  </>;
}

export function Comparator({ nearby, brand, nearbyOrigin, brandOrigin, preferences, onChange }: {
  nearby?: Station;
  brand?: Station;
  nearbyOrigin: Location | null;
  brandOrigin: Location | null;
  preferences: Preferences;
  onChange: (patch: Partial<Preferences>) => void;
}) {
  const liters = preferences.liters.trim() ? Number(preferences.liters) : NaN;
  const { cashbackType, travelEnabled } = preferences;
  const percentage = cashbackType === 'percentage';
  const cashbackInput = percentage ? preferences.cashbackPercentage : preferences.cashback;
  const cashbackValue = cashbackInput.trim() ? Number(cashbackInput) : NaN;
  const cashback = percentage ? cashbackValue : cashbackInEuros(cashbackValue, preferences.unit);
  const litersError = !Number.isFinite(liters) || liters <= 0;
  const cashbackError = !Number.isFinite(cashback) || cashback < 0 || (percentage && cashback > 100);
  const settings = readComparisonSettings(preferences, nearby, brand, nearbyOrigin, brandOrigin);
  const advanced = travelEnabled || settings.limited;
  let result: ComparisonResult | undefined;
  let error = '';
  if (nearby && brand && !litersError && !cashbackError) {
    if (nearby.id === brand.id) error = 'Has seleccionado la misma estación en ambos listados. Elige dos estaciones distintas para comparar alternativas; el cashback no crea una segunda gasolinera.';
    else if (!settings.invalidLimits && !settings.invalidTravel) {
      try { result = comparePrices(nearby.price, brand.price, liters, cashback, { ...settings.options, cashbackType }); }
      catch (e) { error = (e as Error).message; }
    }
  }
  const travelFlipsWinner = result?.travel && result.winner === 'nearby' && result.effectivePrice < nearby!.price;
  const missingDistances = settings.nearbyDistance.amount === undefined || settings.brandDistance.amount === undefined;
  const pendingMessage = error ? 'Revisa los datos para ver una comparación válida.'
    : litersError || cashbackError || settings.invalidLimits ? 'Revisa los valores del comparador.'
    : !nearby || !brand ? 'Selecciona una estación en cada listado para descubrir cuál compensa.'
    : settings.invalidTravel && missingDistances ? 'Completa las distancias adicionales de ida para calcular el coste real.'
    : 'Revisa los valores del desplazamiento.';
  function switchUnit(unit: Preferences['unit']) {
    onChange({ unit, cashback: convertCashbackInput(preferences.cashback, preferences.unit, unit) });
  }
  return <section className="comparator" id="comparador" aria-labelledby="compare-title">
    <div className="section-heading compare-heading"><div><h2 id="compare-title">Las cuentas, claras.</h2><p>El precio del surtidor no siempre es el precio final.</p></div></div>
    <div className="compare-controls">
      <div className="field"><label htmlFor="liters">Litros a repostar</label><div className="input-suffix"><input id="liters" type="number" min="0" step="any" inputMode="decimal" value={preferences.liters} onChange={e => onChange({ liters: e.target.value })} aria-invalid={litersError} aria-describedby={litersError ? 'liters-error' : undefined}/><span>litros</span></div>{litersError && <p className="field-error" id="liters-error">Introduce una cantidad mayor que cero.</p>}</div>
      <div className="field">
        <label id="cashback-type-label" htmlFor="cashback-type">Tipo de cashback</label>
        <Select id="cashback-type" value={cashbackType} options={CASHBACK_TYPES} onValueChange={value => onChange({ cashbackType: value })}/>
      </div>
      <div className="field cashback-field">
        <label htmlFor="cashback">Cashback de la estación de marca <span className="optional">Solo opción B</span></label>
        <div className={percentage ? 'input-suffix' : 'cashback-input'}>
          <input id="cashback" type="number" min="0" max={percentage ? 100 : undefined} step="any" inputMode="decimal"
            value={cashbackInput}
            onChange={event => onChange(percentage ? { cashbackPercentage: event.target.value } : { cashback: event.target.value })}
            aria-invalid={cashbackError} aria-describedby={cashbackError ? 'cashback-error' : 'cashback-hint'}/>
          {percentage ? <span>%</span> : <>
            <label id="cashback-unit-label" className="sr-only" htmlFor="cashback-unit">Unidad del cashback</label>
            <Select id="cashback-unit" variant="borderless" value={preferences.unit} options={CASHBACK_UNITS} onValueChange={switchUnit}/>
          </>}
        </div>
        {cashbackError
          ? <p className="field-error" id="cashback-error">{percentage ? 'Introduce un porcentaje entre 0 y 100.' : 'Introduce un cashback igual o mayor que cero.'}</p>
          : <p id="cashback-hint" className="field-hint">{percentage ? 'Se aplica al importe del combustible de la opción B.' : 'Introduce el cashback de tu promoción.'}</p>}
      </div>
    </div>
    <ComparisonSettings settings={settings} preferences={preferences} onChange={onChange}/>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="comparison-cards">
      <article className={`comparison-card ${result?.winner === 'nearby' ? 'winner' : ''}`} data-option="nearby" aria-label="Coste de la gasolinera cercana">
        <div className="comparison-card-heading"><span className="comparison-option">A · Cercana</span>{result?.winner === 'nearby' && <span className="winner-label"><Icon name="check" size={14}/>Mejor opción</span>}</div>
        <h3>{nearby?.name || 'Tu estación cercana'}</h3><p className="comparison-address">{nearby ? `${nearby.address} · ${nearby.municipality}` : 'Selecciona una gasolinera en el listado A.'}</p>
        <dl>
          <div><dt>Precio gasóleo A</dt><dd>{nearby ? `${decimal(nearby.price)} €/L` : '—'}</dd></div>
          <div><dt>Litros a repostar</dt><dd>{!litersError ? `${quantity(liters)} L` : '—'}</dd></div>
          {travelEnabled && <>
            <div><dt>Coste del repostaje</dt><dd>{result ? money(result.nearbyTotal) : '—'}</dd></div>
            <TravelRows trip={result?.travel?.nearby}/>
          </>}
        </dl>
        <div className="total"><span>{travelEnabled ? 'Coste total real' : 'Coste total'}</span><strong>{result ? money(result.nearbyReal) : '—'}</strong></div>
      </article>
      <article className={`comparison-card ${result?.winner === 'brand' ? 'winner' : ''}`} data-option="brand" aria-label="Coste de la gasolinera de marca">
        <div className="comparison-card-heading"><span className="comparison-option">B · Con cashback</span>{result?.winner === 'brand' && <span className="winner-label"><Icon name="check" size={14}/>Mejor opción</span>}</div>
        <h3>{brand?.name || 'Tu estación de marca'}</h3><p className="comparison-address">{brand ? `${brand.address} · ${brand.municipality}` : 'Selecciona una gasolinera en el listado B.'}</p>
        <dl>
          <div><dt>Precio original</dt><dd>{brand ? `${decimal(brand.price)} €/L` : '—'}</dd></div>
          {advanced && <div><dt>Litros a repostar</dt><dd>{!litersError ? `${quantity(liters)} L` : '—'}</dd></div>}
          <div><dt>{percentage ? 'Cashback del repostaje' : 'Cashback por litro'}</dt><dd>{cashbackError ? '—' : percentage ? `${quantity(cashback)} %` : `−${decimal(cashback)} €/L`}</dd></div>
          <div className="effective-row"><dt>Precio efectivo</dt><dd>{result ? `${decimal(result.effectivePrice)} €/L` : '—'}</dd></div>
          <div><dt>{advanced ? 'Coste original del repostaje' : <>Coste original · {!litersError ? `${quantity(liters)} L` : '—'}</>}</dt><dd>{result ? money(result.brandOriginal) : '—'}</dd></div>
          <div><dt>{advanced ? 'Cashback aplicado' : 'Cashback total'}</dt><dd>{result ? `−${money(result.cashbackTotal)}` : '—'}</dd></div>
          {travelEnabled && <>
            <div><dt>Coste efectivo del repostaje</dt><dd>{result ? money(result.brandTotal) : '—'}</dd></div>
            <TravelRows trip={result?.travel?.brand}/>
          </>}
        </dl>
        <div className="total"><span>{travelEnabled ? 'Coste total real' : 'Coste efectivo'}</span><strong>{result ? money(result.brandReal) : '—'}</strong></div>
      </article>
    </div>
    <div className={`conclusion ${result && result.winner !== 'tie' ? 'has-result' : ''}`} role="status" aria-live="polite" aria-atomic="true">
      {result ? result.winner === 'tie' ? <>
        <Icon name="info"/><p><strong>{travelEnabled ? 'Ambas gasolineras tienen el mismo coste total.' : 'Las dos opciones cuestan lo mismo.'}</strong>
          <br/>{money(result.nearbyReal)} al repostar {quantity(liters)} litros{travelEnabled ? ', con el desplazamiento incluido.' : '. Elige la que más te convenga.'}</p>
      </> : <>
        <span className="conclusion-icon"><Icon name="check" size={23}/></span>
        <p>Te conviene repostar en <strong>{result.winner === 'brand' ? brand!.name : nearby!.name}.</strong>
          {travelFlipsWinner && <><br/>Aunque {brand!.name} tiene un precio efectivo por litro inferior, el desplazamiento hace que A sea más económica.</>}
          <br/>Ahorrarás <strong>{money(Math.abs(result.difference))}</strong> al repostar {quantity(liters)} litros{travelEnabled ? ', con el desplazamiento incluido.' : '.'}
        </p>
        <span className="savings">{money(Math.abs(result.difference))}<small>de ahorro total</small></span>
      </> : <><Icon name="info"/><p>{error && !advanced ? 'Revisa la selección o el cashback para ver una comparación válida.' : pendingMessage}</p></>}
    </div>
    {result && advanced && <ComparisonInsights result={result} percentageBasePrice={percentage ? brand!.price : undefined}/>}
    {result && !advanced && percentage && <div className="break-even"><Icon name="info" size={18}/><div><h3>¿Con qué cashback o precio original compensa?</h3>
      {result.breakEven <= 0
        ? <p>{result.breakEven < 0 ? 'La estación de marca ya es más barata sin cashback.' : 'Con un 0 % las dos opciones empatan. Cualquier porcentaje positivo hace más económica la estación de marca.'}</p>
        : <p>Con los precios actuales, B necesita un cashback del <strong>{decimal((result.breakEven / brand!.price) * 100, 2)} %</strong> para empatar. Con un porcentaje mayor, B ahorra.</p>}
      {cashback === 100
        ? <p>Con el 100 % de cashback, el coste efectivo del repostaje de B es cero.</p>
        : <p>Con un cashback del {quantity(cashback)} %, las dos opciones empatan si el precio de surtidor de B es <strong>{decimal(nearby!.price / (1 - cashback / 100))} €/L</strong>. Por debajo de ese precio, B ahorra.</p>}
    </div></div>}
    {result && !advanced && !percentage && <div className="break-even"><Icon name="info" size={18}/><div><h3>¿Con qué cashback o precio original compensa?</h3>
      <p>{result.breakEven < 0 ? <>La estación de marca ya es más barata sin cashback: {decimal(-result.breakEven)} €/L menos.</> : result.breakEven === 0 ? <>Los precios originales son iguales. Cualquier cashback positivo hace más económica la estación de marca.</> : <>Con los precios originales actuales, el punto de equilibrio del cashback es <strong>{decimal(result.breakEven)} €/L</strong> ({quantity(result.breakEven * 100)} céntimos/L). Con ese cashback, empatan; con uno mayor, gana la estación de marca; con uno menor, la cercana.</>}</p>
      <p>Con el cashback introducido de {decimal(cashback)} €/L, el punto de equilibrio es <strong>{decimal(nearby!.price + cashback)} €/L</strong> para el precio original del gasóleo en {brand!.name}. Por debajo de ese precio de surtidor, gana la estación de marca; por encima, la cercana. A ese precio, empatan.</p>
      <p className="muted">Con un cashback fijo por litro, los litros cambian el ahorro total, no qué estación gana.</p></div></div>}
    <p className="comparison-disclaimer">El cashback es una devolución posterior según las condiciones de la promoción. El cálculo utiliza los límites que indiques. {travelEnabled ? 'El coste del desplazamiento depende de los kilómetros y el consumo introducidos.' : 'El coste del desplazamiento se calcula al activar su opción.'}</p>
  </section>;
}
