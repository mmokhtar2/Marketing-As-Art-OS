// What the Dashboard's charts plot, derived from one stored result and from nothing else.
//
// Every plotted value is a Fig, so it names the stored path it comes from. A chart is a list of views (one per option
// of its switch), and each view is one of the five shapes of chart-view.ts. Words written here carry no digits.
import type { DemoEntry, DemoResult } from './types';
import type { ChartSpec, ChartView, Series, Tone } from './chart-view';
import { makers, type Makers, type Part } from './view-model';
import { earned } from './wording';

export type Slot =
  | 'forecast' | 'allocation' | 'makeup' | 'limits' | 'timeline' | 'vehicles' | 'stops' | 'percentiles' | 'thresholds'
  | 'ranges' | 'measures' | 'calibration' | 'drivers' | 'interval' | 'baseline' | 'stances' | 'sensitivity';
export type Charts = Partial<Record<Slot, ChartSpec>>;

const one = (id: string, name: Part[], tone: Tone = 1): Series => ({ id, name, tone });
const indices = (list: unknown) => (list as unknown[]).map((_, i) => i);

function forecastCharts(id: string, result: DemoResult, m: Makers): Charts {
  const rows = indices(result.outputs.forecast);
  const levels: number[] = result.outputs.levels;
  const time = rows.map((i) => m.txt(`outputs.forecast.${i}.time`));
  const shown = levels.map((_, k) => m.fig(`outputs.levels.${k}`));
  const widestFirst = indices(levels).reverse();
  const rangeName = (k: number): Part[] => [shown[k], '% range'];
  return {
    forecast: {
      id: `${id}:forecast`,
      title: 'Forecast',
      zoom: true,
      text: ['Line chart of ', m.txt('outputs.series'), ' from ', time[0], ' to ', time[time.length - 1],
        ': the point forecast with its ranges.'],
      views: [{
        kind: 'line',
        series: [one('point', ['point forecast']),
          ...levels.map((_, k) => one(`band-${k}`, rangeName(k), (k === 0 ? 2 : 3) as Tone))],
        x: rows.map((i) => ({ label: [time[i]], at: i })),
        bands: widestFirst.map((k) => ({
          series: `band-${k}`,
          lo: rows.map((i) => m.fig(`outputs.forecast.${i}.lo_${levels[k]}`)),
          hi: rows.map((i) => m.fig(`outputs.forecast.${i}.hi_${levels[k]}`)),
        })),
        lines: [{ series: 'point', points: rows.map((i) => m.fig(`outputs.forecast.${i}.point`)) }],
      }],
    },
  };
}

function limitsChart(id: string, result: DemoResult, m: Makers): ChartSpec | undefined {
  const rows = (result.outputs.constraints as any[]).map((c, i) => ({ c, i }))
    .filter(({ c }) => typeof c.share_limit !== 'number'); // a rearranged share rule reads against zero
  if (!rows.length) return undefined;
  return {
    id: `${id}:limits`,
    title: 'Used against limit',
    text: ['Bar chart of the amount used and the stored limit for each constraint. Each pair has its own scale.'],
    views: [{
      kind: 'bars',
      scale: 'row',
      series: [one('used', ['used'], 1), one('limit', ['limit'], 2)],
      rows: rows.map(({ i }) => ({
        label: [m.txt(`outputs.constraints.${i}.name`), ' (', m.txt(`outputs.constraints.${i}.sense`), ')'],
        values: [
          { series: 'used', fig: m.fig(`outputs.constraints.${i}.activity`) },
          { series: 'limit', fig: m.fig(`outputs.constraints.${i}.rhs`) },
        ],
      })),
    }],
  };
}

function allocationCharts(id: string, result: DemoResult, m: Makers): Charts {
  const o = result.outputs;
  const items: { id: string; value: number }[] = o.allocation;
  const at = (i: number) => ({ label: m.txt(`outputs.allocation.${i}.id`), fig: m.fig(`outputs.allocation.${i}.value`) });
  const portfolio = o.problem_class === 'QP';
  const yesNo = o.problem_class === 'MIP' && items.every((r) => r.value === 0 || r.value === 1);
  const total = m.fig('outputs.allocation', 'count');
  let view: ChartView;
  if (yesNo) {
    view = {
      kind: 'units',
      series: [one('chosen', ['chosen'], 1), one('left', ['not chosen'], 2)],
      items: items.map((r, i) => ({
        label: at(i).label, value: at(i).fig, series: r.value === 1 ? 'chosen' as const : 'left' as const,
      })),
    };
  } else {
    // A portfolio shows every weight, zero ones too; other plans show what was given an amount, largest first.
    const order = items.map((r, i) => ({ r, i })).filter(({ r }) => portfolio || Math.abs(r.value) > 1e-9)
      .sort((a, b) => Math.abs(b.r.value) - Math.abs(a.r.value) || a.i - b.i);
    view = {
      kind: 'bars',
      scale: 'shared',
      series: [one('amount', [portfolio ? 'weight' : 'amount'])],
      rows: order.map(({ i }) => ({ label: [at(i).label], values: [{ series: 'amount', fig: at(i).fig }] })),
    };
  }
  const charts: Charts = {
    allocation: {
      id: `${id}:allocation`,
      title: portfolio ? 'Portfolio weights' : 'Allocation',
      text: yesNo
        ? ['Grid of the ', total, ' items, marking which were chosen.']
        : portfolio
          ? ['Bar chart of the weight given to each of the ', total, ' holdings.']
          : ['Bar chart of the amount given to each item that received one, out of ', total, ' items.'],
      views: [view],
    },
    limits: limitsChart(id, result, m),
  };
  if (portfolio) {
    charts.makeup = {
      id: `${id}:makeup`,
      title: 'Portfolio objective and its parts',
      text: ['Bar chart of the linear part, the risk part and the objective of the recommended portfolio.'],
      views: [{
        kind: 'bars',
        scale: 'shared',
        series: [one('part', ['stored value'])],
        rows: ([['linear part', 'linear'], ['risk part', 'risk'], ['objective', 'value']] as const)
          .map(([name, key]) => ({
            label: [name], values: [{ series: 'part', fig: m.fig(`outputs.objective.${key}`) }],
          })),
      }],
    };
  }
  return charts;
}

function scheduleCharts(id: string, result: DemoResult, m: Makers): Charts {
  const all: any[] = result.outputs.assignments ?? [];
  const timed = all.map((a, i) => ({ ...a, i })).filter((a) => typeof a.start === 'number');
  if (!timed.length) return {};
  const names = [...new Set(timed.map((a) => a.resource as string))]
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const lanes = names.map((name, k) => {
    const mine = timed.filter((a) => a.resource === name).sort((a, b) => a.start - b.start);
    return {
      series: `lane-${k}`,
      label: m.txt(`outputs.assignments.${mine[0].i}.resource`),
      blocks: mine.map((a) => ({
        label: m.txt(`outputs.assignments.${a.i}.demand`), start: m.fig(`outputs.assignments.${a.i}.start`),
        end: m.fig(`outputs.assignments.${a.i}.end`), more: [],
      })),
    };
  });
  return {
    timeline: {
      id: `${id}:timeline`,
      title: 'Schedule timeline',
      text: ['Timeline with one row for each resource and one block for each of the ',
        m.fig('outputs.assignments', 'count'), ' assignments.'],
      views: [{ kind: 'lanes', attr: 'data-block', series: lanes.map((l) => one(l.series, [l.label])), lanes }],
    },
  };
}

function routeCharts(id: string, result: DemoResult, m: Makers): Charts {
  const routes = indices(result.outputs.routes);
  const names = routes.map((r) => m.txt(`outputs.routes.${r}.vehicle`));
  const measures = [
    ['distance', 'distance'], ['load', 'load'], ['stops', 'stop_count'], ['back at minute', 'return_arrival'],
    ['cost', 'cost'],
  ] as const;
  const lanes = routes.map((r) => ({
    series: `lane-${r}`,
    label: names[r],
    blocks: indices(result.outputs.routes[r].stops).map((s) => {
      const at = `outputs.routes.${r}.stops.${s}`;
      return {
        label: m.txt(`${at}.stop`), start: m.fig(`${at}.service_start`), end: m.fig(`${at}.departure`),
        more: [
          { label: ['arrival minute'], fig: m.fig(`${at}.arrival`) },
          { label: ['load after'], fig: m.fig(`${at}.load_after`) },
          { label: ['distance from previous'], fig: m.fig(`${at}.distance_from_previous`) },
        ],
      };
    }),
  }));
  return {
    vehicles: {
      id: `${id}:vehicles`,
      title: 'Routes by vehicle',
      text: ['Bar chart comparing the ', m.fig('outputs.routes', 'count'),
        ' vehicles by the measure chosen with the switch. Distances are in the unit stated with the result: ',
        m.txt('outputs.distance_unit'), '.'],
      choice: { label: 'Measure', options: measures.map(([name]) => [name]) },
      views: measures.map(([name, key]) => ({
        kind: 'bars' as const,
        scale: 'shared' as const,
        series: [one('measure', [name])],
        rows: routes.map((r) => ({
          label: [names[r]], values: [{ series: 'measure', fig: m.fig(`outputs.routes.${r}.${key}`) }],
        })),
      })),
    },
    stops: {
      id: `${id}:stops`,
      title: 'Stop timeline',
      text: ['Timeline with one row for each vehicle and one block for each stop, from the start of service to ' +
        'departure, in the time unit stated with the result: ', m.txt('outputs.time_unit'), '.'],
      views: [{ kind: 'lanes', attr: 'data-stop', series: lanes.map((l) => one(l.series, [l.label])), lanes }],
    },
  };
}

function simulationCharts(id: string, result: DemoResult, m: Makers): Charts {
  const o = result.outputs;
  const keys = Object.keys(o.base.percentiles).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const x = keys.map((key) => ({
    label: ['percentile ', m.fig(`outputs.base.percentiles.${key}`, 'key')] as Part[], at: Number(key.slice(1)),
  }));
  const marked = keys.map((key, i) => ({ key, i }))
    .filter(({ key }) => ['p5', 'p25', 'p50', 'p75', 'p95'].includes(key)).map(({ i }) => i);
  const base = { series: 'base', points: keys.map((key) => m.fig(`outputs.base.percentiles.${key}`)), marked };
  const scenarios = indices(o.scenarios);
  const names = scenarios.map((s) => m.txt(`outputs.scenarios.${s}.name`));
  const baseSeries = one('base', ['base case'], 1);
  const views: ChartView[] = scenarios.length
    ? scenarios.map((s) => ({
      kind: 'line',
      series: [baseSeries, one('stress', [names[s]], 2)],
      x,
      bands: [],
      lines: [base, {
        series: 'stress', points: keys.map((key) => m.fig(`outputs.scenarios.${s}.percentiles.${key}`)),
      }],
      notes: [['Mean under this scenario: ', m.fig(`outputs.scenarios.${s}.mean`), '; change in mean: ',
        m.fig(`outputs.scenarios.${s}.change_in_mean`), '.']],
    }))
    : [{ kind: 'line', series: [baseSeries], x, bands: [], lines: [base] }];
  const charts: Charts = {
    percentiles: {
      id: `${id}:percentiles`,
      title: 'Risk percentiles',
      text: ['Line chart of the stored percentiles of ', m.txt('outputs.metric'),
        ' in the base case and in the stress scenario chosen with the switch.'],
      ...(scenarios.length > 0 && { choice: { label: 'Scenario', options: names.map((n) => [n] as Part[]) } }),
      views,
    },
  };
  if (o.thresholds.length) {
    charts.thresholds = {
      id: `${id}:thresholds`,
      title: 'Samples past each threshold',
      text: ['Bar chart of the share of samples past each stored threshold, on a scale from none to all.'],
      views: [{
        kind: 'bars',
        scale: 'unit',
        series: [one('share', ['share of samples'])],
        rows: indices(o.thresholds).map((i) => ({
          label: [m.txt(`outputs.thresholds.${i}.name`)],
          values: [{ series: 'share', fig: m.fig(`outputs.thresholds.${i}.probability`) }],
        })),
      }],
    };
  }
  if (o.sensitivity.length) {
    charts.ranges = {
      id: `${id}:ranges`,
      title: 'Metric with each input low and high',
      text: ['Range chart showing, for each input, the metric with that input at its low end and at its high end ' +
        'while the others stay in the middle.'],
      views: [{
        kind: 'range',
        zero: false,
        series: [one('low', ['input low'], 2), one('high', ['input high'], 3)],
        rows: indices(o.sensitivity).map((i) => ({
          label: [m.txt(`outputs.sensitivity.${i}.variable`)],
          marks: [
            { series: 'low', fig: m.fig(`outputs.sensitivity.${i}.low`) },
            { series: 'high', fig: m.fig(`outputs.sensitivity.${i}.high`) },
          ],
        })),
      }],
    };
  }
  return charts;
}

function predictionCharts(id: string, result: DemoResult, m: Makers): Charts {
  const o = result.outputs;
  if (!o.metrics) return {};
  const measures: [string, string][] = o.task === 'classification'
    ? [['AUC', 'auc'], ['precision-recall AUC', 'pr_auc'], ['log loss', 'log_loss']]
    : [['mean absolute error', 'mae'], ['root mean squared error', 'rmse']];
  const models = indices(o.metrics);
  const charts: Charts = {
    measures: {
      id: `${id}:measures`,
      title: 'Measures by model',
      text: ['Bar chart comparing the models on later rows by the measure chosen with the switch.'],
      choice: { label: 'Measure', options: measures.map(([name]) => [name]) },
      views: measures.map(([name, key]) => ({
        kind: 'bars' as const,
        scale: 'shared' as const,
        series: [one('measure', [name])],
        rows: models.map((i) => ({
          label: [m.txt(`outputs.metrics.${i}.model`)],
          values: [{ series: 'measure', fig: m.fig(`outputs.metrics.${i}.${key}`) }],
          ...(o.metrics[i].model === o.model_used && { note: 'used' }),
        })),
      })),
    },
  };
  if (o.calibration?.length) {
    charts.calibration = {
      id: `${id}:calibration`,
      title: 'Estimated and observed rates',
      text: ['Bar chart comparing, for each group of later rows, the mean estimate with the rate observed.'],
      views: [{
        kind: 'bars',
        scale: 'shared',
        series: [one('estimate', ['mean estimate'], 1), one('observed', ['observed rate'], 2)],
        rows: indices(o.calibration).map((i) => ({
          label: ['group ', m.fig(`outputs.calibration.${i}.bin`)],
          values: [
            { series: 'estimate', fig: m.fig(`outputs.calibration.${i}.mean_estimate`) },
            { series: 'observed', fig: m.fig(`outputs.calibration.${i}.observed_rate`) },
          ],
          more: [{ label: ['rows'], fig: m.fig(`outputs.calibration.${i}.rows`) }],
        })),
      }],
    };
  }
  if (o.drivers?.length) {
    charts.drivers = {
      id: `${id}:drivers`,
      title: 'What the model relies on',
      text: ['Bar chart of each input’s share of what the model relies on.'],
      views: [{
        kind: 'bars',
        scale: 'unit',
        series: [one('share', ['share'])],
        rows: indices(o.drivers).map((i) => ({
          label: [m.txt(`outputs.drivers.${i}.feature`)],
          values: [{ series: 'share', fig: m.fig(`outputs.drivers.${i}.share`) }],
        })),
      }],
    };
  }
  return charts;
}

function causalCharts(id: string, result: DemoResult, m: Makers): Charts {
  const causal = earned(result);
  const name = causal ? 'estimate' : 'difference';
  return {
    interval: {
      id: `${id}:interval`,
      title: causal ? 'Estimate and its interval' : 'Difference and its interval',
      text: [`Range chart of the ${name} with its stored interval, beside the figure without adjustment. A line ` +
        'marks no difference.'],
      views: [{
        kind: 'range',
        zero: true,
        series: [one('estimate', [name], 1), one('plain', ['without adjustment'], 2)],
        rows: [
          {
            label: [causal ? 'Estimate' : 'Difference'],
            range: { series: 'estimate', lo: m.fig('outputs.interval.low'), hi: m.fig('outputs.interval.high') },
            marks: [{ series: 'estimate', fig: m.fig('outputs.estimate') }],
          },
          { label: ['Without adjustment'], marks: [{ series: 'plain', fig: m.fig('outputs.unadjusted.difference') }] },
        ],
      }],
    },
  };
}

function comparisonCharts(id: string, result: DemoResult, m: Makers): Charts {
  const c = result.comparison!;
  const b = c.baseline;
  const own = m.fig('comparison.baseline.ordi_objective');
  const rule = m.maybe('comparison.baseline.baseline_objective');
  const ruleName: Part[] = ['Simple rule: ', m.txt('comparison.baseline.rule')];
  const better = b.sense === 'maximize' ? 'higher is better' : 'lower is better';
  const stances = indices(c.stances);
  const series = [one('own', ['recommended plan'], 1), one('setting', ['this setting'], 2),
    one('rule', ['simple rule'], 3)];
  return {
    // Left out for a negative objective, where bar lengths would mislead.
    ...(b.ordi_objective >= 0 && (b.baseline_objective === null || b.baseline_objective >= 0) && {
      baseline: {
        id: `${id}:baseline`,
        title: 'Recommended plan against the simple rule',
        text: [`Bar chart of the objective of the recommended plan and of the simple rule; ${better}.`],
        views: [{
          kind: 'bars' as const,
          scale: 'shared' as const,
          series: [one('own', ['recommended plan'], 1), one('rule', ['simple rule'], 3)],
          rows: [
            { label: ['Recommended plan'] as Part[], values: [{ series: 'own', fig: own }] },
            {
              label: ruleName, values: rule ? [{ series: 'rule', fig: rule }] : [],
              ...(!rule && { note: 'no complete plan' }),
            },
          ],
        }],
      },
    }),
    stances: {
      id: `${id}:stances`,
      title: 'Objective by setting',
      text: [`Bar chart of the objective under the setting chosen with the switch, beside the recommended plan and ` +
        `the simple rule; ${better}.`],
      choice: { label: 'Setting', options: stances.map((i) => [m.txt(`comparison.stances.${i}.name`)]) },
      views: stances.map((i) => {
        const at = `comparison.stances.${i}`;
        const run = m.maybe(`${at}.run.objective`);
        const items = m.maybe(`${at}.run.items_changed`);
        return {
          kind: 'bars' as const,
          scale: 'shared' as const,
          series,
          rows: [
            { label: ['Recommended plan'] as Part[], values: [{ series: 'own', fig: own }] },
            {
              label: [m.txt(`${at}.name`), ' setting'] as Part[],
              values: run ? [{ series: 'setting', fig: run }] : [], ...(!run && { note: 'no complete plan' }),
            },
            {
              label: ruleName, values: rule ? [{ series: 'rule', fig: rule }] : [],
              ...(!rule && { note: 'no complete plan' }),
            },
          ],
          notes: [
            ['What it changes: ', m.txt(`${at}.description`)] as Part[],
            ...(items ? [['The plan differs from the recommended one in ', items, ' of ',
              m.fig('comparison.items_total'), '.'] as Part[]] : []),
          ],
        };
      }),
    },
    sensitivity: {
      id: `${id}:sensitivity`,
      title: 'Objective as each input moves',
      text: [`Dot chart of the objective when each listed input moves down and up, beside the recommended plan; ` +
        `${better}.`],
      views: [{
        kind: 'range',
        zero: false,
        series: [one('down', ['input down'], 2), one('own', ['recommended plan'], 1), one('up', ['input up'], 3)],
        rows: c.sensitivity.inputs.map((_, i) => {
          const at = `comparison.sensitivity.inputs.${i}`;
          const down = m.maybe(`${at}.down.run.objective`);
          const up = m.maybe(`${at}.up.run.objective`);
          return {
            label: [m.txt(`${at}.name`)],
            marks: [
              ...(down ? [{ series: 'down', fig: down }] : []),
              { series: 'own', fig: own },
              ...(up ? [{ series: 'up', fig: up }] : []),
            ],
          };
        }),
      }],
    },
  };
}

const BUILDERS: Record<string, (id: string, result: DemoResult, m: Makers) => Charts> = {
  forecast: forecastCharts, allocate: allocationCharts, schedule: scheduleCharts, route: routeCharts,
  simulate: simulationCharts, predict: predictionCharts, causal: causalCharts,
};

export function buildCharts(entry: DemoEntry): Charts {
  const result = entry.sample.result;
  const build = BUILDERS[result.capability];
  if (result.status !== 'succeeded' || !build) return {};
  const m = makers(result);
  const charts = build(entry.id, result, m);
  return result.comparison ? { ...charts, ...comparisonCharts(entry.id, result, m) } : charts;
}
