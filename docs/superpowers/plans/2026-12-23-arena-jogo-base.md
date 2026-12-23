# Arena: jogo base — plano de implementação

> Execução inline, com TDD na simulação e no servidor. A especificação é a fonte das regras e dos números: `../specs/2026-12-23-arena-jogo-base-design.md`.

**Goal:** jogo de tanques 3D multiplayer no navegador, servido por Docker Compose.

**Architecture:** simulação pura e determinística em `apps/game/src/shared`, usada pelo servidor autoritativo (Bun) e pela predição do cliente (Three.js + Vite). O Caddy une o jogo novo e o Clássico em uma porta.

**Restrições globais:** 60 Hz de simulação, 30 Hz de snapshots; sem CDN; interface em português; `three` é a única dependência de execução do cliente.

**Ajuste em relação à spec:** os bots ficam em `shared/bots.ts`, e não em `server/bots`, porque o menu usa a mesma IA para mostrar uma partida de demonstração ao fundo.

## Contratos

```ts
// shared/sim.ts
createState(opts: { mode: ModeId; seed: number; duration?: number }): State
addTank(s: State, o: TankOpts): Tank
controlTank(w: World, t: Tank, i: Input): Acts   // também roda na predição
step(s: State, inputs: Map<number, Input>): void // eventos em s.events
// shared/bots.ts
class Bot { constructor(level: BotLevel, seed: number); think(s: State, me: Tank): Input }
// shared/protocol.ts
parseClient(raw: string): ClientMsg | null
encodeSnapshot(s, me, ack, scores, events): SnapMsg ; decodeTank(row): NetTank
// server/room.ts
class Room { join, reconnect, disconnect, leave, handle(member, msg), tick() }
// client/predict.ts
class Predictor { push(input); reconcile(me, ack) } ; class Interpolator { add(snap); sample(now) }
```

## Tarefas

- [ ] 1. Conteúdo, simulação e testes de regras (`shared/content.ts`, `shared/sim.ts`)
- [ ] 2. Bots e teste de partidas completas (`shared/bots.ts`)
- [ ] 3. Protocolo, salas, servidor e testes com WebSocket real (`shared/protocol.ts`, `server/*`)
- [ ] 4. Predição e interpolação, com teste de rede ruim (`client/predict.ts`, `client/net.ts`)
- [ ] 5. Renderização, efeitos, áudio e entrada (`client/render/*`, `client/audio.ts`, `client/input.ts`)
- [ ] 6. Telas, HUD e fluxo (`client/ui/*`, `client/main.ts`)
- [ ] 7. Rota `/classic`, Dockerfile, Compose, Caddy
- [ ] 8. E2E com dois navegadores, revisão visual por capturas, teste de carga
- [ ] 9. README e DEPLOY
