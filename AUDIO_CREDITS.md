# 《亡命车手》音频来源与致谢

素材由仓库直接提供。第三方素材沿用各自列明的许可。引擎、事故、警笛、战斗和人声成品为 44.1 kHz 单声道 MP3，运行时再计算车位、距离和声像。

## 引擎

给油和收油分别取低、中、高转段，另有独立怠速。对采样做单声道转换、高低通滤波和电平调整，匹配循环短段的首尾相位后做约 28 毫秒交叉淡化。转速档位用于游戏混音，实际录音未附实测转速。表中的时间是所选录音片段的加工范围，含交叉淡化的重叠部分。

### 烈焰街车

采用 Suzuki GS500E 实录《Suzuki GS500E engine start, rev and stop》，作者 ralfengels，许可 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。取自 Freesound HQ MP3。 [原始录音](https://freesound.org/people/ralfengels/sounds/791988/)

| 仓库文件 | 试听输入选段（秒） | 循环时长（秒） |
| --- | --- | --- |
| `assets/audio/engines/flame/idle.mp3` | 1.949–2.805 | 0.828 |
| `assets/audio/engines/flame/low-on.mp3` | 4.400–4.896 | 0.469 |
| `assets/audio/engines/flame/mid-on.mp3` | 4.990–5.375 | 0.357 |
| `assets/audio/engines/flame/high-on.mp3` | 6.309–6.997 | 0.660 |
| `assets/audio/engines/flame/low-off.mp3` | 9.460–9.758 | 0.270 |
| `assets/audio/engines/flame/mid-off.mp3` | 9.200–9.491 | 0.263 |
| `assets/audio/engines/flame/high-off.mp3` | 8.820–9.114 | 0.266 |

### 暴风重机

采用 Harley Sportster 实录《Harley Davidson Sportster - Idling with Engine Revs》，作者 demodave，许可 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。取自 Freesound HQ MP3 约 34～66 秒的试听片段。 [原始录音](https://freesound.org/people/demodave/sounds/502690/)

| 仓库文件 | 试听输入选段（秒） | 循环时长（秒） |
| --- | --- | --- |
| `assets/audio/engines/storm/idle.mp3` | 15.600–16.360 | 0.733 |
| `assets/audio/engines/storm/low-on.mp3` | 19.440–20.285 | 0.817 |
| `assets/audio/engines/storm/mid-on.mp3` | 24.326–24.941 | 0.587 |
| `assets/audio/engines/storm/high-on.mp3` | 10.639–11.120 | 0.452 |
| `assets/audio/engines/storm/low-off.mp3` | 30.210–30.634 | 0.396 |
| `assets/audio/engines/storm/mid-off.mp3` | 29.850–30.185 | 0.307 |
| `assets/audio/engines/storm/high-off.mp3` | 11.310–11.732 | 0.394 |

### 影刃超跑

采用 Yamaha R6 实录《sports_motorbike_motor_engine_r6》，作者 bodhistone，许可 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。给油及高速收油取自预览文件从第 57,200,000 字节起下载后所选 17～42 秒的试听片段。低、中转收油取自从第 33,700,000 字节起下载后所选 3～23 秒的试听片段。怠速用主片段开头的低转发动机声。 [原始录音](https://freesound.org/people/bodhistone/sounds/855305/)

| 仓库文件 | 试听输入选段（秒） | 循环时长（秒） |
| --- | --- | --- |
| `assets/audio/engines/shadow/idle.mp3` | 0.230–0.768 | 0.511 |
| `assets/audio/engines/shadow/low-on.mp3` | 2.220–2.795 | 0.547 |
| `assets/audio/engines/shadow/mid-on.mp3` | 5.130–5.767 | 0.609 |
| `assets/audio/engines/shadow/high-on.mp3` | 13.809–14.334 | 0.496 |
| `assets/audio/engines/shadow/low-off.mp3` | 3.099–3.773 | 0.645 |
| `assets/audio/engines/shadow/mid-off.mp3` | 0.649–1.314 | 0.637 |
| `assets/audio/engines/shadow/high-off.mp3` | 18.809–19.333 | 0.497 |

### 极光战车

采用 Triumph Rocket 3 实录《Triumph Rocket 3 exhaust.wav》，作者 rsn267，许可 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。取自 Freesound HQ MP3。 [原始录音](https://freesound.org/people/rsn267/sounds/584586/)

| 仓库文件 | 试听输入选段（秒） | 循环时长（秒） |
| --- | --- | --- |
| `assets/audio/engines/aurora/idle.mp3` | 15.919–16.544 | 0.597 |
| `assets/audio/engines/aurora/low-on.mp3` | 10.080–10.429 | 0.321 |
| `assets/audio/engines/aurora/mid-on.mp3` | 10.590–10.878 | 0.261 |
| `assets/audio/engines/aurora/high-on.mp3` | 11.320–11.672 | 0.324 |
| `assets/audio/engines/aurora/low-off.mp3` | 6.148–6.732 | 0.555 |
| `assets/audio/engines/aurora/mid-off.mp3` | 12.000–12.248 | 0.220 |
| `assets/audio/engines/aurora/high-off.mp3` | 11.660–11.904 | 0.216 |

### 山鹰越野

原录音出自 OpenMCM2 Free Pack 的 `sound/engine/400/`，由 crspytopgn（OpenMCM2 contributors）独立录制，许可 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。怠速用 YZ450，给油用 YZ450F，收油用 YZ250F。将原始短 OGG 转为 MP3，合并循环边界并调整滤波、电平。 [Free Pack 来源](https://github.com/crspytopgn/openmcm2/blob/main/freepack/CREDITS.md) · [音效逐文件署名](https://pub-18a3400893df4f6dbcc1edfbe934a71c.r2.dev/files/7229ab867a21601e89281f007534c2fbfddd5dd3b014b058b0479e022ebc4da5)

| 仓库文件 | 原始文件 | 循环时长（秒） |
| --- | --- | --- |
| `assets/audio/engines/eagle/idle.mp3` | `YZ450_idle.ogg` | 1.240 |
| `assets/audio/engines/eagle/low-on.mp3` | `YZ450F_onlow_1.ogg` | 1.624 |
| `assets/audio/engines/eagle/mid-on.mp3` | `YZ450F_onmid_1.ogg` | 1.254 |
| `assets/audio/engines/eagle/high-on.mp3` | `YZ450F_onhigh_1.ogg` | 1.398 |
| `assets/audio/engines/eagle/low-off.mp3` | `YZ250F_offlow.ogg` | 0.953 |
| `assets/audio/engines/eagle/mid-off.mp3` | `YZ250F_offmid.ogg` | 1.230 |
| `assets/audio/engines/eagle/high-off.mp3` | `YZ250F_offhigh.ogg` | 1.666 |

## 战斗音效

所有来源按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 使用。队列中的挥空、命中分别播放，命中音效仅包含拟音。在来源选段上去掉静音、调整电平、滤波和首尾淡化。

| 仓库文件 | 原作、作者及来源 | 二次加工 |
| --- | --- | --- |
| `assets/audio/sfx/combat/punch-swing.mp3` | Swish 5，ihitokage。[Freesound](https://freesound.org/people/ihitokage/sounds/395368/) | 保留短拳风。 |
| `assets/audio/sfx/combat/punch-hit.mp3` | 210415 Punching bag, foley, ms.wav，TRP。[Freesound](https://freesound.org/people/TRP/sounds/616953/)；Face Punch, Body Impact, 4x，Kinoton。[Freesound](https://freesound.org/people/Kinoton/sounds/503277/)；Punch_Pack.flac，utti6463。[Freesound](https://freesound.org/people/utti6463/sounds/372878/) | 混合沙袋低音、身体击打与少量脆响，三层起播分别延后 0、3、8 毫秒。 |
| `assets/audio/sfx/combat/kick-swing.mp3` | Woosh 4，ihitokage。[Freesound](https://freesound.org/people/ihitokage/sounds/395339/) | 保留较宽的破风。 |
| `assets/audio/sfx/combat/kick-hit.mp3` | Power Kick, Body Impact, 7x，Kinoton。[Freesound](https://freesound.org/people/Kinoton/sounds/586841/) | 用第二下重踢，保留低频冲击和短尾音。 |
| `assets/audio/sfx/combat/chain-swing.mp3` | Medium chain #2，DenisChardonnet。[BigSoundBank](https://bigsoundbank.com/medium-chain-2-s0361.html)；Real Steel Chain-whip (Multiple cracks)，modusmogulus。[Freesound](https://freesound.org/people/modusmogulus/sounds/791469/) | 以链节摩擦为主，叠入短促甩动，减弱尖锐瞬态。 |
| `assets/audio/sfx/combat/chain-hit.mp3` | S09-07 Hitting chain with metal object; dragging chain; hitting deadened chain.wav，craigsmith。[Freesound](https://freesound.org/people/craigsmith/sounds/675455/)；210415 Punching bag, foley, ms.wav，TRP。[Freesound](https://freesound.org/people/TRP/sounds/616953/)；Medium chain #2，DenisChardonnet。[BigSoundBank](https://bigsoundbank.com/medium-chain-2-s0361.html) | 钝击叠金属撞响和链节余响。 |
| `assets/audio/sfx/combat/bat-swing.mp3` | Swoosh，pasdepoisson。[Freesound](https://freesound.org/people/pasdepoisson/sounds/201216/) | 从 7.99～8.62 秒试听段再裁掉起音前约 183 毫秒。 |
| `assets/audio/sfx/combat/bat-hit.mp3` | Bat Bludgeoning，pasdepoisson。[Freesound](https://freesound.org/people/pasdepoisson/sounds/201217/) | 保留单次棒球棍闷击。 |
| `assets/audio/sfx/combat/baton-swing.mp3` | Woosh (stick swung in the air)，Dalesome。[Freesound](https://freesound.org/people/Dalesome/sounds/352719/) | 取较细木棍的单次挥动。 |
| `assets/audio/sfx/combat/baton-hit.mp3` | Wooden Stick Whacks Medicine Ball.wav，bmacphail。[Freesound](https://freesound.org/people/bmacphail/sounds/569541/) | 保留实心球冲击的低频尾音。 |

## 对手人声

三段均为 MrFossy 的 Freesound 录音，许可 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。缩短起音前和末尾静音，调低峰值，分别作为短哼、失稳痛哼与击落喊叫。

| 仓库文件 | 原作及来源 | 选段（秒） |
| --- | --- | --- |
| `assets/audio/sfx/voices/grunt.mp3` | Voice_AdultMale_PainGrunts_01.wav。[Freesound](https://freesound.org/people/MrFossy/sounds/547203/) | 0.000～0.250 |
| `assets/audio/sfx/voices/pain.mp3` | Voice_AdultMale_PainGrunts_12.wav。[Freesound](https://freesound.org/people/MrFossy/sounds/547195/) | 0.000～0.307 |
| `assets/audio/sfx/voices/fall.mp3` | Voice_AdultMale_DeathScream_02.wav。[Freesound](https://freesound.org/people/MrFossy/sounds/547183/) | 0.013～1.194 |

## 事故和滑移

所有来源按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 使用。分别裁短，调整滤波和电平，做短首尾淡化。

| 仓库文件 | 原作、作者及来源 | 加工 |
| --- | --- | --- |
| `assets/audio/sfx/crashes/collision.mp3` | Car Crash_EXT.wav，PauliusI。[Freesound](https://freesound.org/people/PauliusI/sounds/346299/) | 从原录音约 3.53～4.38 秒取第一个车体冲击。 |
| `assets/audio/sfx/crashes/body-fall.mp3` | BODY FALL - V HVY - DIRT，leonelmail。[Freesound](https://freesound.org/people/leonelmail/sounds/504626/) | 从原录音约 0.35～0.99 秒取泥地落地声。 |
| `assets/audio/sfx/crashes/slide.mp3` | Gravel on asphalt，tedlundwall。[Freesound](https://freesound.org/people/tedlundwall/sounds/223270/) | 从原录音约 9.07～9.96 秒取碎石摩擦。 |
| `assets/audio/sfx/crashes/tire-skid.mp3` | Tires Squeaking.aif，RutgerMuller。[Freesound](https://freesound.org/people/RutgerMuller/sounds/104026/) | 从原录音约 0.13～1.62 秒取轮胎尖响。 |
| `assets/audio/sfx/crashes/metal-scrape.mp3` | Metal on Metal clink and grinding.，See_Cues_Media。[Freesound](https://freesound.org/people/See_Cues_Media/sounds/811765/) | 从原录音约 2.13～3.18 秒取金属刮擦。 |

## 追捕警笛

| 仓库文件 | 作者与许可 | 制作 |
| --- | --- | --- |
| `assets/audio/sfx/police/siren.mp3` | 《亡命车手》项目自制，随源码和网页分发。 | 两轮共 12.16 秒，使用约 595～1385 Hz 的平滑扫频、谐波和轻微响度变化。首尾相位对齐，循环整段。 |

项目作者提供的《Siren on police car (loop)》（SoundDino #25706）仅用于试听对照。SoundDino 公开说明允许在游戏中使用和剪辑，源码仓库内再分发独立音频文件的授权未能核实。正式成品由振荡器合成，未混入参考录音。 [SoundDino 使用说明](https://sounddino.com/) · [警笛目录](https://sounddino.com/en/effects/siren/)

## 配乐

下表文件位于 `assets/audio/music/`。游戏在播放时按曲目调整电平、起播和收尾位置。

| 文件 | 曲目及作者 | 许可与加工 |
| --- | --- | --- |
| `menu/gearhead.mp3` | [Gearhead](https://incompetech.com/music/royalty-free/index.html?Search=Search&isrc=USUAN1100221) · Kevin MacLeod（incompetech.com） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，保留原 MP3 |
| `sunset/sunset.mp3` | 夕阳公路 · 项目作者使用 Gemini 生成并提供 | 保留原始 192 kbps 立体声 MP3 |
| `sunset/super-wreck-roadway.m4a` | [Super Wreck Roadway](https://opengameart.org/content/super-wreck-roadway) · Umplix | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)，由循环版 WAV 转立体声 AAC，保留原人声 |
| `sunset/pump.mp3` | [Pump](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1200012) · Kevin MacLeod（incompetech.com） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，保留原 MP3 |
| `neon/neon.mp3` | 霓虹都市 · 项目作者使用 Gemini 生成并提供 | 保留原始 192 kbps 立体声 MP3 |
| `neon/xenon-phoenix.mp3` | [Xenon Phoenix](https://opengameart.org/content/xenon-phoenix) · continuum.mid and Bloo | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)，保留提供的 MP3 版本 |
| `neon/exhilarate.mp3` | [Exhilarate](https://remote.incompetech.com/music/royalty-free/index.html?Search=Search&isrc=USUAN1300028) · Kevin MacLeod（incompetech.com） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，保留原 MP3 |
| `highland/highland.mp3` | 高原山地 · 项目作者使用 Gemini 生成并提供 | 保留原始 192 kbps 立体声 MP3，游戏在完赛时播放原曲尾段欢呼 |
| `highland/construction.mp3` | [Construction](https://creatorchords.com/music/construction/) · Alexander Nakarada（creatorchords.com） | 按作者 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 说明署名，保留 [FreePD 归档 MP3](https://raw.githubusercontent.com/SoundSafari/CC0-1.0-Music/main/freepd.com/Construction.mp3) |
| `highland/neolith.mp3` | [Neolith](https://incompetech.com/music/royalty-free/index.html?Search=Search&isrc=USUAN1100140) · Kevin MacLeod（incompetech.com） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，保留原 MP3 |
| `snow/snow.mp3` | 雪山悬崖 · 项目作者使用 Gemini 生成并提供 | 保留原始 192 kbps 立体声 MP3 |
| `snow/boss-battle-9-opening.m4a`、`snow/boss-battle-9-loop.m4a` | [Boss Battle #9 Metal](https://opengameart.org/content/boss-battle-9-metal) · nene | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)，分别将开场和循环 WAV 转立体声 AAC |
| `snow/apex.mp3` | [Apex](https://creatorchords.com/music/apex/) · Alexander Nakarada（creatorchords.com） | 按作者 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 说明署名，保留 [FreePD 归档 MP3](https://raw.githubusercontent.com/SoundSafari/CC0-1.0-Music/main/freepd.com/Apex.mp3) |

四首 Gemini 生成曲由项目作者提供，用于本游戏和随附源码。[Google 服务条款](https://policies.google.com/terms?hl=zh-CN) · [Gemini 音乐下载和分享说明](https://support.google.com/gemini/answer/16901237)
