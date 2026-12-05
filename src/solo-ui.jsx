// 公開版（ソロのみ）の表示部品をまとめて window.FxsUI に出す。esbuild で solo-ui.js にまとめる（scripts/build.cjs）。
import {SoloSummary,ResultShell,ResultButton,ResultActions} from './solo-summary.jsx';
import {Help} from './solo-help.jsx';
const SoloResultModel=require('./solo-result-model.cjs');
window.FxsUI={SoloSummary,ResultShell,ResultButton,ResultActions,SoloResultModel,Help};
