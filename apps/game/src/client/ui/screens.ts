/** Telas de menu. Cada função devolve um elemento; quem monta é o App. */
import { LADDER, RUNG } from "../../shared/fps/content";
import { BOT_LEVELS, CLASSES, CLASS_IDS, COLORS, MAPS, MAX_TANKS, MODES, TEAMS, isFps, mapsOf, perkOf, versionName, type BotLevel, type MapChoice, type MapId, type ModeId } from "../../shared/content";
import type { EndMsg, Profile, PublicMember, RoomConfig, RoomMsg } from "../../shared/protocol";
import type { Options } from "../store";
import { FPS, type FpsMapId } from "../../shared/fps/content";
import { FPS_MAPS } from "../../shared/fps/maps";
import { el } from "./dom";

type Fn = () => void;
const btn = (label: string, onclick: Fn, o: Record<string, unknown> = {}) => el("button", { type: "button", cls: "btn", onclick, k: label, ...o }, label);
const back = (f: Fn, label = "Voltar") => btn(label, f, { cls: "btn ghost" });

export function choice<T extends string | number>(name: string, value: T, items: { v: T; label: string }[], set: (v: T) => void, disabled = false) {
  return el("div", { cls: "choice", role: "group", "aria-label": name },
    items.map((i) => el("button", {
      type: "button", "aria-pressed": String(i.v === value), disabled, k: `${name}:${i.v}`, onclick: () => set(i.v),
    }, i.label)));
}
const field = (label: string, control: Node, hint?: string) => el("div", { cls: "field" }, el("span", { cls: "label" }, label), control, hint && el("small", {}, hint));

const logo = () => el("h1", { cls: "logo" }, el("span", {}, "Infra"), el("b", {}, "Arena"));

export const title = (go: Fn, touch: boolean) => el("section", { cls: "screen title", onclick: go }, logo(), el("p", { cls: "press" }, touch ? "Toque para jogar" : "Pressione qualquer tecla"));

export type Mode = "robots" | "guns" | "tanks";
export function menu(a: { quick: Fn; fps: Fn; guns: Fn; create: Fn; join: Fn; train: Fn; garage: Fn; options: Fn; look: (m: Mode) => void }, me: Profile) {
  const mode = (name: string, text: string, tag: string | null, look: Mode, f: Fn, o = {}) =>
    el("button", { type: "button", cls: `mode ${look}`, onclick: f, onfocus: () => a.look(look), onpointerenter: () => a.look(look), k: name, ...o },
      el("b", {}, name), el("span", {}, text), tag && el("em", {}, tag));
  const item = (label: string, text: string, f: Fn) => el("button", { type: "button", cls: "item", onclick: f, k: label }, el("b", {}, label), el("span", {}, text));
  return el("section", { cls: "screen menu" }, logo(),
    el("nav", { "aria-label": "Menu" },
      el("div", { cls: "modes" },
        mode("FPS", "Primeira pessoa, em seis mapas de infraestrutura", "até 10 pessoas", "robots", a.fps, { autofocus: true }),
        mode("Gun Game", `A arma muda a cada ${RUNG} eliminações`, null, "guns", a.guns),
        mode("Tanques", "Nove tecnologias, quatro mapas", null, "tanks", a.quick)),
      el("div", { cls: "items" },
        item("Criar sala", "Convide o time por link", a.create),
        item("Entrar com código", "Alguém já criou a sala", a.join),
        item("Treino", "Só você contra bots", a.train),
        item("Garagem", me.name ? `${me.name}, de ${CLASSES[me.cls].name}` : "Escolha tanque, cor e nick", a.garage),
        item("Opções", "Vídeo, som e controles", a.options))));
}

export function garage(me: Profile, o: { done: (p: Profile) => void; back: Fn; preview: (p: Profile) => void; action: string }) {
  const p = { ...me };
  const name = el("input", { cls: "text", value: p.name, maxlength: 16, placeholder: "Seu nick", "aria-label": "Nick", autocomplete: "off", spellcheck: "false", k: "name" });
  const error = el("p", { cls: "error", role: "alert" });
  const detail = el("div", { cls: "detail" }), classes = el("div", { cls: "classes" }), colors = el("div", { cls: "colors", role: "group", "aria-label": "Cor" });
  const bar = (label: string, v: number, max: number, text: string) =>
    el("div", { cls: "stat" }, el("span", {}, label), el("i", {}, el("b", { style: `width:${(v / max) * 100}%` })), el("em", {}, text));
  const draw = () => {
    const c = CLASSES[p.cls], n = (v: number) => v.toLocaleString("pt-BR");
    detail.replaceChildren(
      el("p", { cls: "blurb" }, el("b", {}, c.kind), ` ${c.blurb}`),
      bar("Vida", c.hp, 240, n(c.hp)), bar("Velocidade", c.speed, 13.2, n(c.speed)), bar("Alcance", c.attack.range, 34, `${n(c.attack.range)} m`),
      el("dl", { cls: "kit", style: `--c:${c.accent}` },
        el("dt", {}, "Ataque"), el("dd", {}, c.attack.text),
        el("dt", { cls: "sup" }, "Super"), el("dd", {}, el("b", {}, c.super.name), ` ${c.super.text}`),
        ...[2, 3, 4].flatMap((l) => [el("dt", {}, versionName(l)), el("dd", {}, perkOf(p.cls, l))])));
    for (const b of classes.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.id === p.cls));
    for (const b of colors.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.id === p.color));
    o.preview(p);
  };
  classes.append(...CLASS_IDS.map((id) => el("button", { type: "button", "data-id": id, style: `--c:${CLASSES[id].accent}`, onclick: () => { p.cls = id; draw(); } }, el("b", {}, CLASSES[id].name), el("span", {}, CLASSES[id].role))));
  colors.append(...COLORS.map((c, i) => el("button", { type: "button", "data-id": c, style: `--c:${c}`, "aria-label": `Cor ${i + 1}`, onclick: () => { p.color = c; draw(); } })));
  draw();
  const submit = () => {
    p.name = name.value.trim();
    if ([...p.name].length < 2) { error.textContent = "O nick precisa ter pelo menos 2 letras."; name.focus(); return; }
    o.done(p);
  };
  return el("section", { cls: "screen side" }, el("h2", {}, "Garagem"),
    el("form", { onsubmit: (e: Event) => { e.preventDefault(); submit(); } },
      field("Nick", name), error, classes, field("Cor", colors), detail,
      el("div", { cls: "row" }, el("button", { type: "submit", cls: "btn main" }, o.action), back(o.back))));
}

export function join(o: { go: (code: string) => void; back: Fn }) {
  const input = el("input", { cls: "text code", maxlength: 5, placeholder: "ABCDE", "aria-label": "Código da sala", autocomplete: "off", spellcheck: "false", autofocus: true });
  return el("section", { cls: "screen side" }, el("h2", {}, "Entrar com código"),
    el("form", { onsubmit: (e: Event) => { e.preventDefault(); const c = input.value.trim().toUpperCase(); if (c.length === 5) o.go(c); else input.focus(); } },
      field("Código da sala", input, "São 5 letras ou números. Quem criou a sala vê o código na tela."),
      el("div", { cls: "row" }, el("button", { type: "submit", cls: "btn main" }, "Entrar"), back(o.back))));
}

export function train(level: BotLevel, mode: ModeId, touch: boolean, o: { mode: (m: ModeId) => void; set: (l: BotLevel) => void; go: Fn; back: Fn }) {
  const fps = isFps(mode), guns = mode === "gungame", text = fps ? {
    intern: "Demoram a reagir e erram bastante. Bom para aprender o mapa.",
    mid: "Buscam armas, gingam e atiram em rajadas.",
    senior: "Reagem rápido, miram melhor e usam o dash para escapar.",
  }[level] : {
    intern: "Atiram devagar e erram bastante. Bom para aprender os controles.",
    mid: "Antecipam seu movimento e disputam os power-ups.",
    senior: "Desviam de tiros, recuam para se curar e usam habilidades.",
  }[level];
  return el("section", { cls: "screen side" }, el("h2", {}, "Treino"),
    field("Modo", choice("Modo", mode, [{ v: "ffa" as ModeId, label: "Tanques" }, { v: "fps" as ModeId, label: "FPS" }, { v: "gungame" as ModeId, label: "Gun Game" }], o.mode)),
    field("Nível dos bots", choice("Nível", level, (Object.keys(BOT_LEVELS) as BotLevel[]).map((v) => ({ v, label: BOT_LEVELS[v].name })), o.set), text),
    touch ? touchHelp(fps, guns) : controlsHelp(fps, guns),
    el("ul", { cls: "tips" }, (guns ? [`São ${LADDER.length} armas, com ${RUNG} eliminações em cada. A última é a marreta, TerraformHammer.`, "A munição não acaba.", "O tiro da Dockzooka explode: atire no chão, perto do alvo.", "Todos recebem um aviso quando alguém chega à última arma."] : fps ? ["Há sete armas para achar no mapa. A LambdaSniper está no topo, no centro.", touch ? "A TerraformHammer está sempre com você: troque de arma até chegar nela." : "A TerraformHammer está sempre com você: aperte F.", "A LambdaSniper carrega antes de atirar. Depois do primeiro tiro, fica quente e sai mais rápido.", "A ForkBomb quica e explode em 1,5 s: jogue atrás da cobertura. Cada eliminação dá mais uma.", "As bases verdes lançam você para o andar de cima.", "Tiro na cabeça dói mais."] : ["Causar dano carrega o Super.", "Eliminações evoluem seu tanque até a v4 LTS.", "Nuvens escondem você, até atirar ou alguém chegar perto.", "Fique 4 s fora de combate para recuperar vida."]).map((t) => el("li", {}, t))),
    el("div", { cls: "row" }, btn("Começar", o.go, { cls: "btn main", autofocus: true }), back(o.back)));
}
const touchHelp = (fps: boolean, guns: boolean) => {
  const r = (a: string, k: string) => el("tr", {}, el("th", { scope: "row" }, a), el("td", {}, k));
  return el("table", { cls: "keys" }, el("tbody", {}, r("Mover", "Arraste à esquerda"), r("Mirar", "Arraste à direita"),
    fps ? r("Atirar", "Sozinho com a mira em alguém, ou pelo botão") : r("Atirar", "Segure o arraste, ou toque para acertar o mais próximo"),
    fps && !guns && r("Trocar arma", "Toque no nome da arma"), r("Placar", "Toque nos pontos")));
};
const controlsHelp = (fps: boolean, guns = false) => {
  const r = (a: string, k: string, p: string) => el("tr", {}, el("th", { scope: "row" }, a), el("td", {}, k), el("td", {}, p));
  return el("table", { cls: "keys" }, el("thead", {}, el("tr", {}, el("td"), el("th", { scope: "col" }, "Teclado e mouse"), el("th", { scope: "col" }, "Controle"))),
    fps ? el("tbody", {}, r("Mover", "WASD", "Analógico esquerdo"), r("Mirar", "Mouse", "Analógico direito"), r("Atirar", "Botão esquerdo", "RT"), r("Aproximar", "Botão direito", "LT"),
      r("Pular", "Espaço", "A"), r("Dash", "Shift", "B"), !guns && r("Granada", "G", "RB"), !guns && r("Trocar arma", "1 a 9 ou roda", "Y"), !guns && r("Marreta", "F", "X"), r("Placar", "Tab", "Select"))
      : el("tbody", {}, r("Mover", "WASD", "Analógico esquerdo"), r("Mirar", "Mouse", "Analógico direito"), r("Atirar", "Botão esquerdo", "RT"),
      r("Dash", "Espaço", "A"), r("Super", "Botão direito ou E", "LB"), r("Placar", "Tab", "Select")));
};

export function options(v: Options, o: { set: (p: Partial<Options>) => void; back: Fn; fullscreen: Fn | null; touch: boolean }) {
  const slider = (label: string, key: "master" | "music" | "sfx") => {
    const out = el("output", {}, `${v[key]}%`);
    return field(label, el("div", { cls: "slider" }, el("input", {
      type: "range", min: 0, max: 100, value: v[key], "aria-label": label,
      oninput: (e: Event) => { const n = +(e.target as HTMLInputElement).value; out.textContent = `${n}%`; o.set({ [key]: n }); },
    }), out));
  };
  const range = (label: string, key: "sens" | "fov", min: number, max: number, unit: string) => {
    const out = el("output", {}, `${v[key]}${unit}`);
    return field(label, el("div", { cls: "slider" }, el("input", {
      type: "range", min, max, value: v[key], "aria-label": label,
      oninput: (e: Event) => { const n = +(e.target as HTMLInputElement).value; out.textContent = `${n}${unit}`; o.set({ [key]: n }); },
    }), out));
  };
  const flag = (label: string, key: "shake" | "calm" | "stats" | "auto", hint?: string) =>
    field(label, choice(label, v[key] ? 1 : 0, [{ v: 0, label: "Não" }, { v: 1, label: "Sim" }], (n) => o.set({ [key]: !!n })), hint);
  return el("section", { cls: "screen side" }, el("h2", {}, "Opções"),
    field("Qualidade", choice("Qualidade", v.quality, [{ v: "low", label: "Baixa" }, { v: "medium", label: "Média" }, { v: "high", label: "Alta" }], (quality) => o.set({ quality }))),
    slider("Volume geral", "master"), slider("Música", "music"), slider("Efeitos", "sfx"),
    range("FPS: sensibilidade da mira", "sens", 1, 100, ""), range("FPS: campo de visão", "fov", 80, 120, "°"),
    o.touch && flag("FPS: tiro automático", "auto", "Atira quando a mira passa sobre alguém."),
    flag("Tremor de câmera", "shake"), flag("Reduzir clarões", "calm"), flag("Mostrar FPS e atraso da rede (ms)", "stats"),
    el("div", { cls: "row" }, o.fullscreen && btn("Tela cheia", o.fullscreen), back(o.back)));
}

export type RoomActions = {
  start: Fn; ready: (on: boolean) => void; team: (t: number) => void; cfg: (c: Partial<RoomConfig>) => void;
  garage: Fn; leave: Fn; copy: (link: string) => void;
};
export function room(r: RoomMsg, me: number, a: RoomActions) {
  const boss = r.owner === me, humans = r.members.filter((m) => !m.bot), mine = humans.find((m) => m.id === me);
  const link = `${location.origin}/g/${r.code}`, fps = isFps(r.mode), seats = fps ? FPS.players : MAX_TANKS;
  const person = (m: PublicMember) => el("li", { cls: m.on ? "" : "off" },
    el("i", { style: `background:${m.color}` }), el("b", {}, m.name), !fps && el("span", {}, CLASSES[m.cls].name),
    el("em", {}, !m.on ? "Reconectando" : m.id === r.owner ? "Dono" : m.ready ? "Pronto" : "Aguardando"));
  const bots = Math.max(0, Math.min(seats, Math.max(2, r.fill)) - humans.length);
  const list = r.mode === "teams"
    ? el("div", { cls: "teams" }, TEAMS.map((t, i) => el("div", { style: `--c:${t.color}` },
      el("h3", {}, `Time ${t.name}`), el("ul", { cls: "people" }, humans.filter((m) => m.team === i).map(person)),
      mine && mine.team !== i && btn(`Ir para ${t.name}`, () => a.team(i), { cls: "btn small" }))))
    : el("ul", { cls: "people" }, humans.map(person));
  const others = humans.filter((m) => m.id !== r.owner && m.on);
  const about = (m: MapId | FpsMapId) => (fps ? FPS_MAPS[m as FpsMapId] : MAPS[m as MapId]);
  return el("section", { cls: "screen room" },
    el("header", {}, el("h2", {}, "Sala ", el("span", { cls: "roomcode", "data-testid": "code" }, r.code)), btn("Copiar link de convite", () => a.copy(link), { cls: "btn small" })),
    el("div", { cls: "cols" },
      el("div", {}, el("h3", {}, `Jogadores (${humans.length} de ${seats})`), list,
        el("p", { cls: "note" }, bots ? `${bots} ${bots > 1 ? "bots completam" : "bot completa"} a partida.` : "Sem bots nesta partida.")),
      el("div", { cls: "cfg" }, el("h3", {}, boss ? "Partida" : "Partida (definida pelo dono)"),
        field("Modo", choice("Modo", r.mode, (Object.keys(MODES) as ModeId[]).map((v) => ({ v, label: MODES[v].name })), (mode) => a.cfg({ mode }), !boss), MODES[r.mode].text),
        field("Mapa", choice("Mapa", r.map, [{ v: "random" as MapChoice, label: "Sortear" }, ...mapsOf(r.mode).map((v) => ({ v: v as MapChoice, label: about(v).name }))], (map) => a.cfg({ map }), !boss), r.map === "random" ? "Um mapa diferente a cada partida." : about(r.map).text),
        field(fps ? "Total de jogadores" : "Total de tanques", choice("Total", Math.min(r.fill, seats), [0, 4, 6, 8, 10, 12].filter((v) => v <= seats).map((v) => ({ v, label: v ? String(v) : "Só pessoas" })), (fill) => a.cfg({ fill }), !boss)),
        field("Nível dos bots", choice("Nível", r.level, (Object.keys(BOT_LEVELS) as BotLevel[]).map((v) => ({ v, label: BOT_LEVELS[v].name })), (level) => a.cfg({ level }), !boss)),
        field("Jogo rápido", choice("Jogo rápido", r.pub ? 1 : 0, [{ v: 0, label: "Sala privada" }, { v: 1, label: "Sala aberta" }], (n) => a.cfg({ pub: !!n }), !boss), r.pub ? "Qualquer colega pode cair aqui pelo Jogo rápido." : "Só entra quem tem o link ou o código."))),
    el("div", { cls: "row" },
      boss ? btn("Iniciar partida", a.start, { cls: "btn main", autofocus: true })
        : btn(mine?.ready ? "Cancelar pronto" : "Estou pronto", () => a.ready(!mine?.ready), { cls: "btn main", autofocus: true, k: "ready" }),
      btn(fps ? "Nick e cor" : "Trocar tanque", a.garage), back(a.leave, "Sair da sala"),
      boss && others.length > 0 && el("span", { cls: "note" }, `${others.filter((m) => m.ready).length} de ${others.length} prontos`)));
}

export function outcome(e: EndMsg, me: number): { won: boolean | null; text: string } {
  if (e.winner < 0) return { won: null, text: "Empate" };
  const mine = e.rows.find((r) => r.id === me);
  const won = e.mode === "teams" ? mine?.team === e.winner : e.winner === me;
  return { won, text: won ? "Vitória" : "Derrota" };
}
export function result(e: EndMsg, me: number, o: { room: Fn; leave: Fn }) {
  const res = outcome(e, me), who = e.highlight && e.rows.find((r) => r.id === e.highlight!.id);
  const winner = e.rows.find((r) => r.id === e.winner);
  const sub = e.mode === "teams" ? `${TEAMS[0].name} ${e.teamScore[0]} a ${e.teamScore[1]} ${TEAMS[1].name}`
    : winner ? (winner.id === me ? `Você fez ${winner.score} pontos` : `${winner.name} venceu com ${winner.score} ${winner.score === 1 ? "ponto" : "pontos"}`) : "Ninguém desempatou na prorrogação";
  return el("section", { cls: `screen result ${res.won ? "won" : ""}` },
    el("h2", { "data-testid": "outcome" }, res.text), el("p", { cls: "sub" }, sub),
    e.highlight && who && el("div", { cls: "medal" }, el("i", { style: `background:${who.color}` }), el("div", {}, el("b", {}, e.highlight.title), el("span", {}, `${who.name}: ${e.highlight.text}`))),
    el("div", { cls: "scroll" }, el("table", { cls: "scores" },
      el("thead", {}, el("tr", {}, ["Jogador", "Pontos", "Elim.", "Mortes", "Assist.", "Dano", "Precisão", "Versão"].map((h) => el("th", { scope: "col" }, h)))),
      el("tbody", {}, e.rows.map((r) => el("tr", { cls: r.id === me ? "me" : "" },
        el("td", {}, el("i", { style: `background:${e.mode === "teams" ? TEAMS[r.team].color : r.color}` }), r.name),
        [r.score, r.kills, r.deaths, r.assists, r.dealt, `${Math.round(r.accuracy * 100)}%`, versionName(r.level, r.minor, r.patch)].map((v) => el("td", {}, v))))))),
    el("div", { cls: "row" }, btn("Voltar à sala", o.room, { cls: "btn main", autofocus: true }), back(o.leave, "Sair para o menu")));
}

export function pause(cls: Profile["cls"] | null, o: { resume: Fn; options: Fn; leave: Fn; abort: Fn | null; swap: (c: Profile["cls"]) => void }) {
  return el("section", { cls: "screen pause", role: "dialog", "aria-label": "Menu da partida" }, el("h2", {}, "Menu"),
    el("p", { cls: "note" }, "A partida continua enquanto este menu está aberto."),
    btn("Continuar", o.resume, { cls: "btn main", autofocus: true }),
    cls && field("Trocar de tanque", choice("Tanque", cls, CLASS_IDS.map((v) => ({ v, label: CLASSES[v].name })), o.swap), "Vale a partir do próximo renascimento."),
    btn("Opções", o.options), o.abort && btn("Encerrar partida para todos", o.abort), back(o.leave, "Sair da partida"));
}

export const message = (head: string, text: string, actions: { label: string; go: Fn }[]) =>
  el("section", { cls: "screen dialog", role: "alertdialog", "aria-label": head }, el("h2", {}, head), el("p", {}, text),
    el("div", { cls: "row" }, actions.map((a, i) => btn(a.label, a.go, i ? { cls: "btn ghost" } : { cls: "btn main", autofocus: true }))));
export const waiting = (text: string, cancel: Fn) => el("section", { cls: "screen dialog" }, el("div", { cls: "spinner" }), el("p", {}, text), back(cancel, "Cancelar"));
