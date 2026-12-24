# Elenco tech, supers e evolução

Pedido: personagens com referências de linguagens, cloud e Cloud Native, cada um com habilidade própria; ficar mais forte
conforme elimina; dinâmica parecida com a de Brawl Stars. As decisões de design foram delegadas.

Depois, o jogo passou a se chamar **infra-arena** e deixou de conviver com o Robocode original: não há mais `/classic` nem `/lab`.

## Ritmo
- **Munição:** 3 cargas que recarregam sozinhas. Cada tanque tem um ataque de formato próprio.
- **Super:** carrega ao causar dano (e bem devagar com o tempo). Não se perde ao cair. O dano do próprio super não carrega.
- **Nuvens:** escondem quem está dentro. Atirar, levar dano ou ter um inimigo a menos de 3,5 m revela.
- **Recuperação:** 4 s sem atirar nem levar dano e a vida volta aos poucos.
- Dash e power-ups continuam. O ricochete não fere mais quem atirou.

## Elenco
| Tanque | Papel | Ataque | Super |
|---|---|---|---|
| Rust | Linha de frente | Rajada curta de estilhaços | Borrow Checker: toma posse dos tiros e devolve |
| Go | Mobilidade | Sequência rápida que ricocheteia | go func(): tiros em todas as direções |
| Python | Dano contínuo | Veneno | import antigravity: salta paredes e cai com impacto |
| Docker | Suporte pesado | Contêiner que se abre em camadas | Compose Up: escudo para si e aliados próximos |
| Kubernetes | Controle | Tiros paralelos com ricochete | ReplicaSet: pods que atiram sozinhos |
| Terraform | Artilharia | Bloco lançado por cima das paredes | terraform destroy: o plan marca a área, o apply explode |
| Lambda | Assassino | Trio rápido de perto | Scale to Zero: some, e o próximo ataque dobra |
| Prometheus | Atirador | Tiro longo e forte | Alertmanager: revela inimigos e dispara alertas teleguiados |
| OpenTelemetry | Canhão perfurante | Span que atravessa os tanques no caminho | Distributed Trace: feixe largo que atravessa paredes e revela quem acerta |

## Evolução na partida
Eliminação vale 2 de XP (mais 1 por versão que o alvo tiver acima da sua) e assistência vale 1. Não se perde ao cair.
A versão segue o semver: assistência sobe o patch, eliminação sobe o minor e evoluir sobe o major, zerando os números à direita.
Só o major muda a força. Cada major dá +10% de vida e +7% de dano, e muda o modelo.
- **v2** (5 XP): quarta carga de munição.
- **v3** (13 XP): ataque evoluído, específico do tanque.
- **v4 LTS** (24 XP): super evoluído, específico do tanque.

O bônus por derrubar alguém mais evoluído é o mecanismo de virada.

## Mapas
Todos são simétricos, para nenhum time sair na frente. O dono da sala escolhe um ou deixa sortear.
- **Datacenter:** o mapa original, com racks e cabos.
- **Dashboard do Grafana:** barras e linhas dos gráficos são as paredes; as caixas são alertas disparando.
- **Cluster Kubernetes:** quatro nodes em volta do control plane; as caixas são pods, e o ReplicaSet sobe outros.
- **Landscape da CNCF:** cartões de projetos por categoria; os de sandbox quebram.

## Fora do escopo
Progressão permanente entre partidas (etapa 3), modos novos (etapa 2). Os nomes são referências; nenhum logotipo é usado.
O ocultamento é aplicado no cliente: o servidor ainda envia a posição de todos.
