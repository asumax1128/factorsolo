// ソロ専用の「あそびかた」。本体 src/next-help-ui.jsx のうち、基本操作・Perfect・難易度・通常プレイの4項目だけを残したもの。
// 数値はすべてゲーム本体（app.jsx）の定義から渡される。
const GUIDE=require('../ui-next/guide/guide-shots.json');
const STEPS=[['basic','基本操作'],['perfect','Perfect'],['difficulty','難易度'],['solo','ソロモード']];
function Shot({name,marks=[],note,wide}){
 const s=GUIDE.shots[name];if(!s)return null;
 const v=window.FactorVersion?.number?'?v='+window.FactorVersion.number:'';
 return <figure className={'hg-shot'+(wide?' hg-wide':'')} data-guide-shot={name}>
  <div className="hg-frame" style={{aspectRatio:`${s.w} / ${s.h}`}}>
   <img src={'ui-next/guide/'+s.file+v} alt={s.alt} width={s.w} height={s.h} loading="lazy" decoding="async"/>
   {marks.map(([label,n,tone])=>{const m=s.marks.find(x=>x.label===label);return m&&<span key={label} className={'hg-mark'+(tone?' hg-'+tone:'')} style={{left:m.x+'%',top:m.y+'%',width:m.w+'%',height:m.h+'%'}} aria-hidden="true"><b>{n}</b></span>})}
  </div>
  {note&&<figcaption>{note}</figcaption>}
 </figure>;
}
const Art=({name})=>{const s=GUIDE.shots[name];return s?<img className="hg-art" src={'ui-next/guide/'+s.file} alt={s.alt} width={s.w} height={s.h} loading="lazy" decoding="async" data-guide-shot={name}/>:null};
const Play=({onClick,children='遊んでみる'})=><button type="button" className="hg-play" data-guide-play onClick={onClick}>{children} <span aria-hidden="true">→</span></button>;
function Help({tiers,difficulties,missPenalty,timeoutExtra,questionMs,visual={},onClose,onPlay}){
 const top=React.useRef(null);
 const jump=id=>{const el=document.getElementById('hg-'+id);if(el){el.scrollIntoView({behavior:'smooth',block:'start'});el.focus({preventScroll:true});}};
 const shown=t=>t.label==='Fair'?'OK':t.label; // the game shows the 20-second tier as "OK" (timingVisual); the guide matches the screen
 const colorOf=t=>visual[shown(t)]||t.color;
 const perfect=tiers[0],sec=ms=>ms/1000;
 const diffs=Object.entries(difficulties);
 const Step=({id,n,title,lead,children,hero})=><section id={'hg-'+id} tabIndex={-1} className={'hg-step'+(hero?' hg-hero':'')} data-guide-step={id} aria-labelledby={'hg-'+id+'-h'}><header><span className="hg-num">STEP {n}</span><h2 id={'hg-'+id+'-h'}>{title}</h2>{lead&&<p className="hg-lead">{lead}</p>}</header>{children}</section>;
 return <main className="next-help hg" data-next-help ref={top}>
  <div className="hg-top"><button type="button" className="small-button" data-guide-home onClick={onClose}>← タイトルへ戻る</button></div>
  <nav className="hg-toc" aria-label="あそびかたの目次">{STEPS.map(([id,label],i)=><button key={id} type="button" data-toc={id} onClick={()=>jump(id)}><b>{i+1}</b>{label}</button>)}</nav>

  <Step id="basic" n={1} hero title="因数分解の基本操作" lead="上の式を、下の因数タイル2枚のかけ算で作ろう。">
   <ol className="hg-strip" aria-label="操作の流れ" data-guide-strip><li><b>1</b>式を見る</li><li><b>2</b>正しい2枚を探す</li><li><b>3</b>ドラッグして離す</li><li><b>4</b>合体！</li></ol>
   <ol className="hg-flow">
    <li><Shot name="s1-board" marks={[['式',1],['タイル1',2],['タイル2',2]]}/><div><h3><b>1</b>上の式を見る</h3><h3><b>2</b>下のタイルから正しい2枚を探す</h3><p>タイルはイージー{difficulties.easy.tileCount}枚、ノーマル{difficulties.normal.tileCount}枚、ハード{difficulties.hard.tileCount}枚。</p></div></li>
    <li><Shot name="s1-drag" marks={[['押さえる',3],['ここで離す',3,'drop']]}/><div><h3><b>3</b>1枚を押さえたまま、もう1枚までドラッグして離す</h3><p>押さえたタイルは金色の枠になり、指まで線が伸びます。2枚を別々にタップするだけでは答えになりません。</p></div></li>
    <li><Shot name="s1-correct"/><div><h3><b>4</b>正解すると2枚が合体！</h3><p>2枚が水色に光り、式に吸いこまれて次の問題へ。</p></div></li>
    <li className="hg-miss"><Shot name="s1-miss"/><div><h3><b>×</b>まちがえると</h3><p>2枚が赤くなって「Bad」。HPが減り、コンボが途切れて次の問題に進みます。</p></div></li>
   </ol>
   <Play onClick={onPlay}>遊んでみる（難易度を選ぶ）</Play>
  </Step>

  <Step id="perfect" n={2} hero title="Perfectを狙おう！" lead={`出題から${sec(perfect.max)}秒以内に正解するとPerfect！`}>
   <Shot name="s2-perfect" wide marks={[['判定',1,'gold'],['HP',2,'gold']]}/>
   <ul className="hg-points">
    <li><b>1</b>HPが<strong>{perfect.recover}%</strong>回復（いちばん多い）</li>
    <li><b>2</b>HPが100%を超えた分は、1%＝1点として得点に加算</li>
   </ul>
   <p className="hg-note">正解の得点は問題のレベルとコンボで決まります。Perfectで得点の倍率が上がるのではなく、HPの回復と、その超過分が得点になります。</p>
   <table className="hg-judge" data-guide-judge><caption>判定と回復（解答時間は「以内」）</caption><thead><tr><th>画面の表示</th><th>解答時間</th><th>HP回復</th></tr></thead><tbody>
    {tiers.map(t=><tr key={t.label} data-tier={t.label}><th style={{color:colorOf(t)}}>{shown(t)}</th><td>{sec(t.max)}秒以内</td><td>＋{t.recover}%</td></tr>)}
    <tr data-tier="Bad"><th style={{color:visual.Bad||'#FF5C5C'}}>Bad</th><td>ミス・時間切れ</td><td>回復なし</td></tr>
   </tbody></table>
   <p className="hg-note">「OK」は2段階あります（{sec(tiers[4].max)}秒以内は＋{tiers[4].recover}%、{sec(tiers[5].max)}秒以内は＋{tiers[5].recover}%）。</p>
  </Step>

  <Step id="difficulty" n={3} title="難易度を選ぼう" lead="イージー・ノーマル・ハードの3つから選んでスタート。">
   <div className="hg-two"><Shot name="s3-difficulty" marks={[['難易度',1],['スタート',2]]}/>
    <div className="hg-diffs" data-guide-difficulty>{diffs.map(([id,d])=><div key={id} className="hg-diff" data-diff={id} style={{'--d':d.color}}><h3>{d.label}</h3><dl><dt>クリア</dt><dd>{d.clearCount}問</dd><dt>タイル</dt><dd>{d.tileCount}枚</dd><dt>ミス</dt><dd>−{missPenalty[id]}%</dd><dt>時間切れ</dt><dd>−{timeoutExtra[id]}%</dd></dl></div>)}</div>
   </div>
   <p className="hg-note">ミス・時間切れの数字はHPの減り方です（時間切れは、毎秒の減少に加えてさらに減ります）。</p>
   <ul className="hg-bullets"><li>HPは1秒に1%ずつ減り、0%になると終了。1問は{sec(questionMs)}秒で時間切れ（Bad）。</li><li>3問正解するごとに、次のレベルの問題が出るようになります（最大Lv.9）。</li><li>クリアに必要な問題数を解くとクリア。早くクリアするほどタイムボーナスが増えます。</li></ul>
  </Step>

  <Step id="solo" n={4} title="ソロモード" lead="ひとりでじっくり、スコアとクリアを目指そう。">
   <div className="hg-cards">
    <div className="hg-card"><Art name="art-solo"/><h3>通常プレイ</h3><p>難易度を選んで、スコアとクリアを目指そう。ランキングにも挑戦できます。</p><Play onClick={onPlay}/></div>
   </div>
  </Step>

  <div className="hg-top hg-bottom"><button type="button" className="small-button" onClick={()=>{top.current?.scrollIntoView({behavior:'smooth',block:'start'})}}>↑ 目次へ</button><button type="button" className="small-button" onClick={onClose}>← タイトルへ戻る</button></div>
 </main>;
}
export {Help};
