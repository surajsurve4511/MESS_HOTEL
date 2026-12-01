'use client';

/** Accessible, read-only product storytelling; no API or authentication access. Codex, 2026-10-07. */
import { useReducer, type Dispatch, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChefHat, Hotel, RotateCcw, ShieldCheck, Utensils } from 'lucide-react';
import { demoCopy as copy, demoProductIds, demoReducer, demoStories, demoTabTarget, demoView, initialDemoState, type DemoAction, type DemoProduct, type DemoState, type DemoView } from '@/lib/demoContent';
import { siteConfig } from '@/lib/siteConfig';

const icons = { mess: Utensils, restaurant: ChefHat, room_service: Hotel };
type NavigationProps = { state: DemoState; dispatch: Dispatch<DemoAction> };

/** Roving keyboard focus selects a product and starts its story at chapter one. */
function navigateTab(event: KeyboardEvent<HTMLButtonElement>, product: DemoProduct, dispatch: Dispatch<DemoAction>) {
  const selected = demoTabTarget(product, event.key);
  if (!selected) return;
  event.preventDefault();
  dispatch({ type: 'product', product: selected });
  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#demo-tab-${selected}`)?.focus();
}

/** Product tabs separate the three operational stories. */
function ProductTabs({ state, dispatch }: NavigationProps) {
  return <div className="demo-tabs" role="tablist" aria-label={copy.productsLabel}>{demoProductIds.map(product => {
    const Icon = icons[product]; const story = demoStories[product]; const selected = state.product === product;
    return <button type="button" role="tab" id={`demo-tab-${product}`} key={product} aria-selected={selected} aria-controls="demo-panel"
      tabIndex={selected ? 0 : -1} onClick={() => dispatch({ type: 'product', product })} onKeyDown={event => navigateTab(event, product, dispatch)}>
      <Icon size={21} aria-hidden="true" /><span><strong>{story.name}</strong><small>{story.short}</small></span>
    </button>;
  })}</div>;
}

/** Chapter buttons are explicit navigation, never transaction controls. */
function Chapters({ state, dispatch }: NavigationProps) {
  return <nav className="demo-chapters" aria-label={copy.stepsLabel}><p className="demo-overline">{copy.menu}</p>
    {demoStories[state.product].chapters.map((chapter, index) => <button type="button" key={chapter.title} aria-current={index === state.chapter ? 'step' : undefined}
      onClick={() => dispatch({ type: 'chapter', chapter: index })}><span className="demo-step-number">0{index + 1}</span><span>{chapter.title}</span></button>)}
    <p className="demo-sidebar-note"><ShieldCheck size={18} aria-hidden="true" />{copy.sample}</p>
  </nav>;
}

/** Sample totals have explicit units and no connection to a customer ledger. */
function Metrics({ view }: { view: DemoView }) {
  return <dl className="demo-metrics">{view.metrics.map(metric => <div key={metric.label}>
    <dt>{metric.label}</dt><dd>{metric.value}</dd><small>{metric.note}</small>
  </div>)}</dl>;
}

/** A responsive sample activity list keeps service and monetary state distinct. */
function SampleBoard({ view }: { view: DemoView }) {
  return <section className="demo-board" aria-label={copy.sampleBoard}>
    <div className="demo-board-heading"><div><h3>{view.title}</h3><p>{view.subtitle}</p></div><span className="demo-sample-tag">{copy.sample}</span></div>
    <Metrics view={view} />
    <div className="demo-rows">{view.rows.length ? view.rows.map(row => <div className="demo-row" key={row.title}>
      <div><strong>{row.title}</strong><p>{row.detail}</p></div><span>{row.status}</span>
    </div>) : <p className="demo-empty">{copy.empty}</p>}</div>
  </section>;
}

/** Present the selected chapter; a polite status announces changes for screen readers. */
function StoryPanel({ state, dispatch }: NavigationProps) {
  const story = demoStories[state.product]; const chapter = story.chapters[state.chapter]; const last = state.chapter === story.chapters.length - 1;
  return <div className="demo-story">
    <div className="demo-story-heading"><span className="demo-overline" role="status">{copy.step} {state.chapter + 1} / {story.chapters.length} · {chapter.title}</span>
      <button className="demo-reset" type="button" onClick={() => dispatch({ type: 'restart' })}><RotateCcw size={15} aria-hidden="true" />{copy.restart}</button></div>
    <h2>{chapter.title}</h2><p className="demo-story-description">{chapter.detail}</p>
    <SampleBoard view={demoView(state)} />
    <aside className="demo-lesson"><ShieldCheck size={20} aria-hidden="true" /><div><strong>{copy.lesson}</strong><p>{chapter.lesson}</p></div></aside>
    <div className="demo-pagination"><button className="demo-button demo-secondary" type="button" disabled={state.chapter === 0} onClick={() => dispatch({ type: 'previous' })}><ArrowLeft size={17} aria-hidden="true" />{copy.previous}</button>
      {last ? <Link className="demo-button" href="/contact">{copy.contact}<ArrowRight size={17} aria-hidden="true" /></Link> : <button className="demo-button" type="button" onClick={() => dispatch({ type: 'next' })}>{copy.next}<ArrowRight size={17} aria-hidden="true" /></button>}</div>
  </div>;
}

/** Pure presentation for all three stories; dispatch only navigates sample chapters. */
export function DemoPresentation({ state, dispatch }: NavigationProps) {
  const story = demoStories[state.product]; const Icon = icons[state.product];
  return <div className="demo-experience">
    <ProductTabs state={state} dispatch={dispatch} />
    <p className="demo-disclosure">{copy.disclosure}</p>
    <section className="demo-shell" id="demo-panel" role="tabpanel" aria-labelledby={`demo-tab-${state.product}`} tabIndex={0}>
      <header className="demo-shell-header"><span className="demo-brand"><Icon size={20} aria-hidden="true" />{story.name}</span><span>{copy.demoLocation} · {story.location}</span><span className="demo-mode">{state.product === 'mess' ? copy.messMode : copy.previewMode}</span></header>
      <div className="demo-body"><Chapters state={state} dispatch={dispatch} /><StoryPanel state={state} dispatch={dispatch} /></div>
    </section>
    <section className="demo-scope"><div><h2>{copy.scope}</h2><p>{story.scope}</p></div><a className="demo-button demo-secondary" href={`${siteConfig.appUrl}/login`}>{copy.realApp}<ArrowRight size={17} aria-hidden="true" /></a></section>
    <p className="demo-footnote">{copy.liveAppNote}</p>
  </div>;
}

/** Client-side navigation only; refreshing returns to the initial synthetic chapter. */
export default function DemoWalkthrough() {
  const [state, dispatch] = useReducer(demoReducer, initialDemoState);
  return <DemoPresentation state={state} dispatch={dispatch} />;
}
