// ソロの結果表示。本体 src/next-battle-result-ui.jsx から、ソロ（SoloSummary）に使う部品だけを抜き出したもの。表示専用で、結果の判定・保存はしない。
const reduced=()=>typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const TONE=['#72dfce','#f6bd62','#b5a5ff','#83c8ff'];
const ICON={
 reversal:<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 13h20l-5-5M30 23H10l5 5"/></svg>,
 combo:<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 4c2 6 9 9 9 17a9 9 0 0 1-18 0c0-4 2-6 4-8 0 3 2 4 3 4 0-5-1-8 2-13z"/></svg>,
 fast:<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 3 8 20h9l-2 13 13-18h-9z"/></svg>,
 big:<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="18" cy="18" r="13"/><circle cx="18" cy="18" r="6"/></svg>,
 clear:<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="20" r="12"/><path d="M18 12v8l5 3M14 3h8"/></svg>,
 minhp:<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 4 6 9v9c0 8 5 13 12 15 7-2 12-7 12-15V9z"/></svg>
};
function Confetti({on}){return on?<div className="nbr-confetti" aria-hidden="true">{Array.from({length:10},(_,i)=><i key={i} style={{left:(i*9.7+4)+'%',background:TONE[i%4],animationDelay:(i*70)+'ms'}}/>)}</div>:null}
function Tiles({tiles}){return tiles.length>0?<section className="nbr-tiles" aria-label="あなたの成績"><h3>あなたの成績</h3><div>{tiles.map(t=><div className="nbr-tile" key={t.id}><small>{t.label}</small><b className={t.text?'num nbr-tt':'num'}>{t.value}</b><small>{t.unit}</small>{t.note&&<small className="nbr-tn">{t.note}</small>}</div>)}</div></section>:null}
function Highlights({items,title='試合のハイライト'}){return items.length>0?<section className="nbr-hl" aria-label={title}><h3>{title}</h3>{items.map(h=><article className="nbr-card" key={h.id}>{ICON[h.id]||ICON.big}<div><h4>{h.title}{h.tag&&<span className="num">{h.tag}</span>}</h4><p>{h.detail}</p></div></article>)}</section>:null}
function GrowthSection({children}){return children?<section className="nbr-grow" aria-label="成長の記録"><h3>成長の記録</h3><div className="nbr-growslot">{children}</div></section>:null}
function Count({C,to,plain}){return C&&!plain?<C from={0} to={to} ms={900}/>:<>{to}</>}
function SoloSummary({model:m,growth=null,CountUp=null}){
 const rm=reduced();
 return <section className="nbr" data-battle-summary data-kind="S" data-outcome={m.outcome} data-solo-ending={m.cleared?'clear':'gameover'}>
  <header className="nbr-hero" data-outcome={m.outcome}>
   <Confetti on={m.outcome==='win'&&!rm}/>
   <span className="nbr-chip">{m.methodLabel}</span>
   <h2 className="nbr-word" aria-label={m.cleared?'クリア':'ゲームオーバー'}>{m.word}</h2>
   {m.reasonText&&<div className="nbr-reason">{m.reasonText}</div>}
   {m.badges.length>0&&<div className="nbr-badges">{m.badges.map(b=><span key={b}>{b}</span>)}</div>}
   {m.score!=null&&<div className="nbr-score num"><span style={{color:TONE[0]}} data-score={m.score}><Count C={CountUp} plain={rm} to={m.score}/></span><small>点</small></div>}
   {m.note&&<div className="nbr-notes">{m.note}</div>}
  </header>
  <div className="nbr-grid nbr-solo">
   <Tiles tiles={m.tiles}/>
   <Highlights items={m.highlights} title="プレイのハイライト"/>
   <GrowthSection>{growth}</GrowthSection>
  </div>
 </section>;
}

// 本体 src/result-shell.jsx から、ソロの結果画面に使う3部品だけ
function ResultShell({kind,outcome,busy=false,className='',children,...p}){
 return <div className={'rs-scope '+className} data-result-shell data-kind={kind} data-outcome={outcome} data-busy={busy||undefined} aria-busy={busy||undefined} {...p}>{children}</div>;
}
function ResultButton({tone='secondary',children,...p}){return <button type="button" className={'rs-btn rs-'+tone} {...p}>{children}</button>;}
function ResultActions({children,busy=false,note=null,...p}){return <div className="rs-actions" data-busy={busy||undefined} {...p}>{children}{note}</div>;}
export {SoloSummary,ResultShell,ResultButton,ResultActions};
