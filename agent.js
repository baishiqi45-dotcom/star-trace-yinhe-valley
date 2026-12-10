(() => {
  'use strict';

  const DEFAULT_MINIMAX_URL = 'https://api.minimax.cn/v1/chat/completions';
  const DEFAULT_MINIMAX_MODEL = 'MiniMax-M4';
  const STORAGE_KEY_API = 'st_minimax_api_key_v1';
  const STORAGE_KEY_URL = 'st_minimax_api_url_v1';
  const STORAGE_KEY_MODEL = 'st_minimax_model_v1';

  const ALLOWED_ACTIONS = new Set([
    'none',
    'blackout_star',
    'aim_star',
    'show_daylight',
    'show_bluehour',
    'toggle_night_vision',
    'open_film',
    'open_station_merch',
    'open_station_homestay',
    'open_station_study',
    'open_station_drama'
  ]);

  const DRAMAS = [
    {
      id: 'ep01',
      ep: 'EP 01 · 45s',
      title: '42.9 光年外的五车二',
      tag: '科普微剧 · 冬季主打',
      script: '「你看东北山脊上方那颗金黄色的星，它叫五车二。它出发的时候，你还没有出生；走了整整 42.9 年，刚好今晚落进小梁前 791 米的木栏杆上，和你打了个照面。」'
    },
    {
      id: 'ep02',
      ep: 'EP 02 · 50s',
      title: '小梁前熄灭的最后一盏灯',
      tag: '空间凝视 · 暗夜礼仪',
      script: '「山谷里最温柔的仪式，不是点亮一万盏霓虹，而是为你按下『一键全灭』。当最后一点 2200K 暖光轻轻退场，整条燕山银河就会从头顶倾泻下来。」'
    },
    {
      id: 'ep03',
      ep: 'EP 03 · 40s',
      title: '冬天里不迷路的北极星',
      tag: '亲子研学 · 认星启蒙',
      script: '「小朋友，把 41 度星盘转到今晚的时间，面向正北抬起四个拳头的高度——那颗一动不动守在木台西侧的亮星就是北极星，整座山谷的星轨都在围着它轻轻旋转。」'
    }
  ];

  // Safely absorb private stage-device hash config (#mmkey=...) without ever sending it to servers
  function absorbHashConfig() {
    try {
      const h = location.hash || '';
      if (!h.includes('mmkey=') && !h.includes('mmurl=')) return;
      const p = new URLSearchParams(h.replace(/^#/, ''));
      const k = (p.get('mmkey') || '').trim();
      const u = (p.get('mmurl') || '').trim();
      const m = (p.get('mmmodel') || '').trim();
      if (k) localStorage.setItem(STORAGE_KEY_API, k);
      if (u) localStorage.setItem(STORAGE_KEY_URL, u);
      if (m) localStorage.setItem(STORAGE_KEY_MODEL, m);
      p.delete('mmkey'); p.delete('mmurl'); p.delete('mmmodel');
      const rest = p.toString();
      history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : ''));
    } catch (_) {}
  }

  function getConfig() {
    try {
      return {
        apiKey: (localStorage.getItem(STORAGE_KEY_API) || '').trim(),
        apiUrl: (localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_MINIMAX_URL).trim(),
        model: (localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_MINIMAX_MODEL).trim()
      };
    } catch (_) {
      return { apiKey: '', apiUrl: DEFAULT_MINIMAX_URL, model: DEFAULT_MINIMAX_MODEL };
    }
  }

  function saveConfig({ apiKey, apiUrl, model }) {
    try {
      if (apiKey !== undefined) {
        const clean = String(apiKey).trim();
        if (clean) localStorage.setItem(STORAGE_KEY_API, clean);
        else localStorage.removeItem(STORAGE_KEY_API);
      }
      if (apiUrl !== undefined) {
        const cleanU = String(apiUrl).trim();
        if (cleanU) localStorage.setItem(STORAGE_KEY_URL, cleanU);
        else localStorage.removeItem(STORAGE_KEY_URL);
      }
      if (model !== undefined) {
        const cleanM = String(model).trim();
        if (cleanM) localStorage.setItem(STORAGE_KEY_MODEL, cleanM);
        else localStorage.removeItem(STORAGE_KEY_MODEL);
      }
    } catch (_) {}
    return getConfig();
  }

  function hasLiveLLM() {
    const cfg = getConfig();
    // Allow either direct MiniMax key on stage device OR a custom proxy URL (non-default endpoint)
    return Boolean(cfg.apiKey) || (cfg.apiUrl && cfg.apiUrl !== DEFAULT_MINIMAX_URL);
  }

  // ==================== ON-DEVICE EMBODIED SPATIAL AGENT (0ms, 100% OFFLINE RELIABLE) ====================
  function runLocalAgent(rawInput, telemetry, persona) {
    const q = (rawInput || '').trim();
    const ql = q.toLowerCase();
    const top = telemetry.topStars && telemetry.topStars[0]
      ? telemetry.topStars[0]
      : { id: 'capella', name: '五车二', en: 'Capella', dir: '东北', az: 56, alt: 35, ly: 42.9, constName: '御夫座' };
    const moon = telemetry.moon || { phaseName: '蛾眉月', illum: 5, grade: '极佳' };
    const isKids = persona === 'kids';

    // 1. Specific bright star lookup + aim
    const starAliases = [
      ['polaris', ['北极星', 'polaris', '小熊座']],
      ['capella', ['五车二', 'capella', '御夫座']],
      ['vega', ['织女', 'vega', '天琴座']],
      ['sirius', ['天狼', 'sirius', '大犬座']],
      ['betelgeuse', ['参宿四', '猎户', 'betelgeuse']],
      ['rigel', ['参宿七', 'rigel']],
      ['aldebaran', ['毕宿五', '金牛座']],
      ['altair', ['牛郎', 'altair', '天鹰座']],
      ['deneb', ['天津四', '天鹅座']],
      ['arcturus', ['大角', '牧夫座']]
    ];
    for (const [id, kws] of starAliases) {
      if (kws.some((k) => ql.includes(k))) {
        const s = (telemetry.allStars || []).find((x) => x.id === id) || top;
        const reply = isKids
          ? `找到啦！已经帮你关掉木楼灯光，镜头正对准${s.name}（${s.constName}）！它在${s.dir}方、仰角约 ${Math.round(s.alt)}°，它的星光跑了 ${s.ly} 光年才来到小梁前哦。`
          : `已为你切换观星全灭并将 360° 镜头锁定至${s.name}（${s.constName}）：此刻位于${s.dir} ${Math.round(s.az)}°、仰角 ${Math.round(s.alt)}°，距地球约 ${s.ly} 光年。`;
        return {
          engine: 'local',
          reply,
          action: 'blackout_star',
          starId: s.id,
          actionLabel: `已调用空间总控 · 观星全灭并锁定${s.name}`,
          followups: ['把当前星空冲印成 35mm 底片', '带小朋友来研学怎么玩？']
        };
      }
    }

    // 2. Blackout / tonight Milky Way / brightest star
    if (/(全灭|熄灯|关灯|银河|今晚|明晚|看星|最亮|适合观星|月相|抬头)/.test(q)) {
      const reply = isKids
        ? `啪哒！我已经帮你把 791 米木楼的灯全部关掉啦～今晚是${moon.phaseName}（照度 ${moon.illum}%，暗夜${moon.grade}），抬头看${top.dir}方就能先找到闪亮的${top.name}，它离我们足足有 ${top.ly} 光年呢！`
        : `已为你执行木楼「一键全灭」进入零光污染暗场！今日实算为${moon.phaseName}（月面照度 ${moon.illum}% · 暗夜${moon.grade}），镜头已自动瞄准此刻高悬${top.dir} ${Math.round(top.az)}°、仰角 ${Math.round(top.alt)}° 的${top.name}（${top.ly} 光年）。`;
      return {
        engine: 'local',
        reply,
        action: 'blackout_star',
        starId: top.id,
        actionLabel: `已调用空间总控 · 一键全灭并锁定${top.name}`,
        followups: ['帮我冲印这张 35mm 底片', '阴天或冬天看不到星怎么办？', '住汤河口民宿怎么领透卡？']
      };
    }

    // 3. Daylight / Blue hour / Red light night vision
    if (/(白天|午后|日照|晴光)/.test(q)) {
      return {
        engine: 'local',
        reply: '已把 791 米观星台切到 16:00 夏日晴光态！白天上山虽然看不到银河，但举起我们的 35mm 建筑光学透卡对准木楼轮廓，照样能拍出银河拱桥的电影感大片。',
        action: 'show_daylight',
        actionLabel: '已调用光影引擎 · 切换 16:00 午后晴光',
        followups: ['切回蓝调时刻', '一键全灭看银河', '35mm 透卡多少钱？']
      };
    }
    if (/(蓝调|黄昏|开灯|恢复灯光)/.test(q)) {
      return {
        engine: 'local',
        reply: '已恢复 18:35 蓝调星幕与 2200K 游览微光。左廊悬垂晶石星幕与 1.2 米珠光《星迹》刚好点亮，右侧楼梯井 100% 留空保证通行安全。',
        action: 'show_bluehour',
        actionLabel: '已调用光影引擎 · 恢复 18:35 蓝调星幕',
        followups: ['熄灯看今晚银河', '住汤河口民宿怎么领透卡？']
      };
    }
    if (/(红光|护眼|darksky|暗适应)/.test(q)) {
      return {
        engine: 'local',
        reply: '已为你开启 DarkSky 暗夜红琥珀护眼滤镜！红光波段不会破坏肉眼暗适应，看清 40.88°N 亮星方位后就可以放心放下手机，用真眼看银河。',
        action: 'toggle_night_vision',
        actionLabel: '已调用视觉护眼 · 开启 DarkSky 红光',
        followups: ['带小朋友来研学怎么玩？', '一键全灭看银河']
      };
    }

    // 4. Kids / Study tour / Education / School
    if (/(研学|科普|小孩|孩子|小朋友|亲子|学校|机构|教具|课程)/.test(q)) {
      return {
        engine: 'local',
        reply: '太适合亲子和学校研学啦！我们把「北纬 41° 实体旋转星盘 + 35mm 透卡 + AI 小星科普模式」打包成轻资产标准教具包，赋能本地民宿、研学机构与村民向导：晴夜上木台实测，阴雨或冬季用 360° 全景 B 计划照常开课！已为你打开 3 步研学任务卡。',
        action: 'open_station_study',
        actionLabel: '已切换科普研学 · 打开 3 步任务包',
        followups: ['阴天或冬天看不到星怎么办？', '熄灯看今晚银河', '这套文创和教具包多少钱？']
      };
    }

    // 5. Homestay / Lodging / THK-791
    if (/(民宿|住|过夜|联名|福利|券|房卡|获客)/.test(q)) {
      return {
        engine: 'local',
        reply: '我们和汤河口周边精品民宿打造了「星光联名民宿」：民宿批采 35mm 透卡作为住客伴手礼，住客凭房卡联名码（可体验演示码 THK-791）就能在本平台解锁「民宿住客专属 35mm 联名底片水印」与暗夜观星攻略，帮民宿留住过夜客、帮我们零广告费获客！',
        action: 'open_station_homestay',
        actionLabel: '已直达星光驿站 · 汤河口民宿联名核销',
        followups: ['帮我冲印 35mm 联名底片', '这套文创多少钱？']
      };
    }

    // 6. Micro-drama / IP story / Narrative
    if (/(故事|短剧|微剧|剧场|叙事|动画|视频|引流)/.test(q)) {
      return {
        engine: 'local',
        reply: '我是从 791 米木台星光里醒来的《星迹》！北电团队正结合自研 Vodex 工作台低成本周更 30–60 秒《星迹·银河谷》星空科普微短剧，把“空间凝视”变成公域种草入口，视频直接挂同一个二维码导流文创与线下打卡。已为你展开 3 集微剧企划！',
        action: 'open_station_drama',
        actionLabel: '已直达星光驿站 · 《星迹》IP 微剧场',
        followups: ['熄灯看今晚银河', '这套文创怎么买、多少钱？']
      };
    }

    // 7. Merch / Pricing / Business / Ownership / Weather / Film
    if (/(冲印|底片|拍照|照片|明信片)/.test(q)) {
      return {
        engine: 'local',
        reply: '没问题！已直接采集你刚才瞄准的 360° 观星台取景，送进端侧 35mm 星光暗房——约 17 毫秒本地出片，微信里长按就能保存到相册！',
        action: 'open_film',
        actionLabel: '已直采 VR 画面 · 打开 35mm 暗房',
        followups: ['住汤河口民宿怎么领透卡？', '熄灯看今晚银河']
      };
    }
    if (/(买|文创|价格|多少钱|透卡|星盘|礼盒|赚钱|变现|毛利)/.test(q)) {
      return {
        engine: 'local',
        reply: '我们把实体文创做成三档清晰矩阵：35mm 光学透卡 28–38 元（走量引流 & 民宿入住礼，毛利约 70%）；北纬 41° 旋转星盘 58–68 元（亲子研学教具）；90mm 珠光《星迹》三件套礼盒 128–168 元（影都与民宿伴手礼）。已为你打开「星光驿站」橱窗！',
        action: 'open_station_merch',
        actionLabel: '已直达星光驿站 · 实体文创橱窗',
        followups: ['山上的木楼产权归谁？', '住汤河口民宿怎么领透卡？']
      };
    }
    if (/(产权|归属|木楼归谁|租|建|落地|谁出钱|融资)/.test(q)) {
      return {
        engine: 'local',
        reply: '权责非常清楚：791m 木楼与山地产权 100% 归镇村与原场方，我们不拿地、不租房、不重资产垫资施工；我们轻资产提供「微更新设计 + 实体文创 + 一码数字中枢 + IP 运营」，先用业务回款小批跑通文创与民宿联名，空间微更新待踏勘后按点位轻采购合作。',
        action: 'none',
        followups: ['这套文创怎么买、多少钱？', '带小朋友来研学怎么玩？']
      };
    }
    if (/(阴天|下雨|雾霾|冬天|冷|看不到)/.test(q)) {
      return {
        engine: 'local',
        reply: '我们专门设计了「晴夜 A 计划 + 阴雨 B 计划」：晴夜在木楼一键全灭看真银河；遇到白天、阴雨或深冬，举起 35mm 透卡照样借景出片，打开我的 360° 全景 VR 就能一键模拟暗夜银河并完成 41° 星盘科普，全年 365 天都能运营！',
        action: 'blackout_star',
        starId: top.id,
        actionLabel: '已演示阴雨 B 计划 · 360° 全灭银河模拟',
        followups: ['带小朋友来研学怎么玩？', '住汤河口民宿怎么领透卡？']
      };
    }
    if (/(时序拓扑|公司|vodex|团队|白子烨|你们是谁|agent)/i.test(q)) {
      return {
        engine: 'local',
        reply: '我是北京时序拓扑科技有限公司创造的《星迹》！团队扎根怀柔杨宋中国影都，由北电青年创作者组成，兼具影视级叙事审美与 AI Agent 工程力，自研了视听制片工作台 Vodex——正是靠这套工作流，我们把空间视觉、印刷级透卡和 360° 具身交互同步落地。',
        action: 'none',
        followups: ['讲个《星迹》小剧场故事', '熄灯看今晚银河']
      };
    }

    // Default warm Star Guide response with live telemetry
    return {
      engine: 'local',
      reply: `你好呀，我是驻守在汤河口小梁前 791 米观星台的「小星」✨ 今晚实算为${moon.phaseName}（照度 ${moon.illum}% · 暗夜${moon.grade}），此刻${top.dir}方最亮的是${top.name}。你可以让我帮你一键熄灯找星、规划亲子研学、核销民宿透卡，或听一段《星迹》星空微剧！`,
      action: 'none',
      followups: ['熄灯看今晚银河，先找哪颗星？', '带小朋友来研学怎么玩？', '住汤河口民宿怎么领透卡？']
    };
  }

  // ==================== MINIMAX-M4 LIVE LLM ENGINE (WITH 5.5s TIMEOUT + ZERO-FAIL LOCAL FALLBACK) ====================
  function buildSystemPrompt(telemetry, persona) {
    const starsStr = (telemetry.topStars || [])
      .map((s) => `${s.name}(${s.id}, ${s.constName}, ${s.dir}${Math.round(s.az)}°, 仰角${Math.round(s.alt)}°, ${s.ly}光年)`)
      .join('；');
    const moon = telemetry.moon || { phaseName: '蛾眉月', illum: 5, grade: '极佳' };
    const tone = persona === 'kids'
      ? '请用温暖、活泼、小朋友听得懂的科普童趣口吻回复。'
      : '请用温润、克制、真诚专业的向导口吻回复。';

    return [
      '你是「小星（《星迹》）」，一颗驻守在北京市怀柔区汤河口镇小梁前 791m 观星台的珠光五角星具身空间向导，由怀柔杨宋中国影都的北京时序拓扑科技有限公司（北电团队，自研 Vodex 制片工作台与 AI Agent 工作流）创造。',
      tone,
      '【实时实测环境数据（回答天文与月相时必须严格使用以下真数据，绝不编造）】',
      `- 北京时间：${telemetry.beijingDate} ${telemetry.beijingTime}`,
      `- 今日实算月相：${moon.phaseName}，月面照度 ${moon.illum}%，暗夜适宜度：${moon.grade}`,
      `- 北纬 40.88° 此刻高空亮星：${starsStr}`,
      `- 观星台当前状态：木楼全灭=${telemetry.blackout ? '已全灭' : '蓝调/微光'}，暗夜红光=${telemetry.nightVision ? '开启' : '关闭'}，民宿联名权益=${telemetry.homestayUnlocked ? '已解锁' : '未解锁'}`,
      '【项目真实口径（绝不乱承诺）】',
      '- 空间：130m 沿山三段轻介入（原位保留五处去向的半环星门 / 8 支免拉线太阳能石阶 / 791m 右梯留空左廊星幕与木楼总控一键全灭）。',
      '- 文创：35mm 光学透卡 28-38 元（引流与民宿礼，印刷稿已就绪）、北纬 41° 旋转星盘 58-68 元（研学教具）、90mm 珠光《星迹》礼盒 128-168 元。',
      '- 商业与产权：木楼和山地产权 100% 归镇村与场方，我们不拿地不垫资，做轻资产设计+文创+一码数字中枢+IP 微短剧引流；通过民宿联名批采/分润、B2B 研学教具包（晴夜 A 计划 + 阴雨 360° 全景 B 计划）与系统复制变现。',
      '- 严禁单独出现“怀柔文旅”四字。',
      '【输出格式强制要求】',
      '只输出纯 JSON（不要任何 markdown 代码块或额外解释），格式：',
      '{"reply":"45到85字精炼中文回复","action":"可选值之一","starId":"若选blackout_star/aim_star填capella/polaris/vega/sirius/betelgeuse/aldebaran等，否则空字符串","actionLabel":"若触发action填简短中文执行提示如 已调用空间总控 · 观星全灭并锁定五车二","followups":["2个简短后续提问"]}',
      '可用 action：none, blackout_star, aim_star, show_daylight, show_bluehour, toggle_night_vision, open_film, open_station_merch, open_station_homestay, open_station_study, open_station_drama。'
    ].join('\n');
  }

  function extractJSON(text) {
    if (!text) return null;
    const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const body = fence ? fence[1].trim() : cleaned;
    try { return JSON.parse(body); } catch (_) {}
    const brace = body.match(/\{[\s\S]*\}/);
    if (brace) {
      try { return JSON.parse(brace[0]); } catch (_) {}
    }
    return null;
  }

  async function ask(userText, telemetry, history, persona) {
    const cfg = getConfig();
    if (!hasLiveLLM()) {
      return runLocalAgent(userText, telemetry, persona);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

      const msgs = [{ role: 'system', content: buildSystemPrompt(telemetry, persona) }];
      (history || []).slice(-4).forEach((m) => {
        if (m && (m.role === 'user' || m.role === 'assistant') && m.text) {
          msgs.push({ role: m.role, content: m.text });
        }
      });
      msgs.push({ role: 'user', content: userText });

      const resp = await fetch(cfg.apiUrl, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: cfg.model || DEFAULT_MINIMAX_MODEL,
          messages: msgs,
          temperature: 0.65,
          max_tokens: 1024,
          reasoning_effort: 'low'
        })
      });
      clearTimeout(timer);

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const rawContent = data && data.choices && data.choices[0] && data.choices[0].message
        ? (data.choices[0].message.content || '')
        : '';
      const parsed = extractJSON(rawContent);
      if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
        const act = ALLOWED_ACTIONS.has(parsed.action) ? parsed.action : 'none';
        return {
          engine: 'minimax',
          model: cfg.model || DEFAULT_MINIMAX_MODEL,
          reply: parsed.reply.trim(),
          action: act,
          starId: typeof parsed.starId === 'string' ? parsed.starId.trim() : '',
          actionLabel: typeof parsed.actionLabel === 'string' ? parsed.actionLabel.trim() : '',
          followups: Array.isArray(parsed.followups) ? parsed.followups.slice(0, 3) : []
        };
      }
      // If model returned plain natural prose without JSON, still show MiniMax's real reply!
      const plain = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (plain) {
        const localHint = runLocalAgent(userText, telemetry, persona);
        return {
          engine: 'minimax',
          model: cfg.model || DEFAULT_MINIMAX_MODEL,
          reply: plain.slice(0, 140),
          action: localHint.action,
          starId: localHint.starId,
          actionLabel: localHint.actionLabel,
          followups: localHint.followups
        };
      }
      throw new Error('Empty model content');
    } catch (_) {
      clearTimeout(timer);
      return runLocalAgent(userText, telemetry, persona);
    }
  }

  function speak(text, enabled) {
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      if (!enabled || !text) return;
      const u = new SpeechSynthesisUtterance(text.replace(/[✨⚡✦]/g, ''));
      u.lang = 'zh-CN';
      u.rate = 1.06;
      u.pitch = 1.12;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }

  absorbHashConfig();

  globalThis.StarTraceAgent = {
    DRAMAS,
    DEFAULT_MINIMAX_URL,
    DEFAULT_MINIMAX_MODEL,
    getConfig,
    saveConfig,
    hasLiveLLM,
    ask,
    runLocalAgent,
    speak
  };
})();
