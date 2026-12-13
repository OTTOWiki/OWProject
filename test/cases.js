/** 浏览器和 CLI 共用的用例；依赖宿主全局或 Node 内置模块的用例由 cases-node.js 注册。 */
import './cases-config.js';
import './cases-patterns.js';
import './cases-collision.js';
import './cases-feedback.js';
import './cases-pools.js';
import './cases-stages.js';
import './cases-boss-dps.js';
import './cases-smoke.js';
import './cases-load.js'; // 浏览器：动态 import 主模块；Node 跳过
import './cases-loadanim.js';
import './cases-edges.js';
import './cases-chapter-invariants.js';
import './cases-bg-schema.js';
import './cases-menu-repeat.js';
import './cases-mobile.js';
import './cases-audio.js';
import './cases-stage-remediation.js';
import './cases-navigation.js';
