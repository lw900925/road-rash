import type { Preferences } from '../../platform/profile'
import './help.css'

function keyboard() {
  return [
    ['转向', '<kbd>A</kbd> <kbd>D</kbd> 或 <kbd>←</kbd> <kbd>→</kbd>'],
    ['油门 / 刹车', '<kbd>W</kbd> / <kbd>S</kbd>，也可用 <kbd>↑</kbd> / <kbd>↓</kbd>'],
    ['左攻 / 右攻', '<kbd>J</kbd> / <kbd>K</kbd>'],
    ['氮气 / 加速', '<kbd>空格</kbd>'],
    ['暂停', '<kbd>Esc</kbd> 或 <kbd>P</kbd>，也可点上方按钮']
  ]
}

function touch({steering, automatic}: Preferences) {
  return [
    ['转向', steering === 'stick'
      ? '左拇指按住摇杆，从落指处向左或向右拖动。松手回正。'
      : '左拇指点按方向键微调，按住持续转向。'],
    ['油门', automatic
      ? '自动给油，按住右下的刹车可减速。'
      : '按住左侧油门，水平拖动可同时转向。右下刹车优先。'],
    ['左攻 / 右攻', '用右拇指按右侧上排对应按钮。'],
    ['氮气 / 加速', '长按右下氮气，空瓶时显示「加速」。'],
    ['暂停', '点画面上方的「暂停」。']
  ]
}

export function drawHelp(list: HTMLElement, settings: Preferences, mobile: boolean) {
  list.innerHTML = `
    <div class="rp-guide">
      <section class="rp-guide-driving" aria-labelledby="rp-drive-title">
        <h3 id="rp-drive-title">驾驶按键</h3>
        <p>${mobile ?
          '横屏比赛，竖屏可以查看说明。左手转向，右手出招、刹车或加速。' :
          '左攻和右攻以骑手的左右为准。'}</p>
        <dl>${(mobile ? touch(settings) : keyboard()).map(([label, hint]) =>
          `<div><dt>${label}</dt><dd>${hint}</dd></div>`).join('')}</dl>
        <p>切到后台、失去焦点或比赛中转屏会暂停。回到游戏并转回横屏后，点上方的「恢复」。</p>
      </section>
      <section class="rp-guide-play" aria-labelledby="rp-play-title">
        <h3 id="rp-play-title">公路规则</h3>
        <dl>
          <div><dt>近身攻击</dt><dd>点按左攻或右攻出拳，有道具时自动使用。按住满 300 毫秒发动同侧侧踢，继续按住每秒约踢三脚。同一目标在 0.8 秒内连续命中可连击。</dd></div>
          <div><dt>补给与氮气</dt><dd>驶过道具补给获取武器，拾取闪电补氮气，扳手最多修复 25 点耐久。按住氮气可脱离跟速，耗尽后继续全油门。</dd></div>
          <div><dt>警摩追捕</dt><dd>留意通缉星级和来车提示。警摩持续贴近时，低速会累积被捕进度，尽快加速拉开距离。</dd></div>
          <div><dt>经典竞速</dt><dd>与车队争名次，比较完赛用时和排名。车辆损坏或被捕会退赛。</dd></div>
          <div><dt>无尽乱斗</dt><dd>里程、惊险超车和击倒都能得分。5 秒内接续惊险超车或击倒可提高倍率，最高 ×2。车辆损坏或被捕时结算。</dd></div>
        </dl>
        <a href="${import.meta.env.BASE_URL}audio-credits.html" target="_blank" rel="noopener">音乐与音效署名（新标签页）</a>
      </section>
    </div>`
}
