# Experimentos Range v2

Base de 1.623.192 CEPs com 464.100 pontos. Os dois leitores novos foram verificados em todos os registros contra o SQLite. Coordenadas comparadas por distância aproximada em metros.

| Variante | Divisor | Página | Arquivo | Gzip | Vazias | Máxima atual | Máxima com geo completa | Erro p50/p95 em metros |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 384 MB | 598369 | 640 | 382956160 | 166 | 35917 | 596 | 608 | 1,02 / 15,32 |
| 512 MB | 998681 | 512 | 511324672 | 417 | 192559 | 475 | 501 | 0,54 / 13,71 |

Os primos foram escolhidos pela menor contagem máxima por página, entre os primos nos intervalos 598001–599999 e 998001–999999. Em empate, usamos o menor excesso acumulado acima de 10 e 8 registros respectivamente.

## HTTP local

Três rodadas de 4.000 CEPs por variante, 2.035 presentes por rodada, 60 aquecimentos, alternando os leitores. Mediana dos percentis das rodadas em ms, incluindo rede local e decodificação. A primeira rodada foi mais lenta e variável.

| Variante | p50 | p95 | p99 |
|---|---:|---:|---:|
| v1 | 0,6818 | 1,4990 | 2,3688 |
| 320 | 0,6432 | 1,4448 | 2,0151 |
| 384 | 0,6687 | 1,4410 | 1,7152 |
| 512 | 0,6325 | 1,4382 | 1,9525 |

## Crescimento

Mesmas sementes nos três formatos, textos de CEPs existentes, novos números a até 1.000 posições do original, quatro bytes de localização por registro. Inclui tentativas de reordenação. Máximos em bytes, contando oito rodadas de 20%. Uma página excedente basta para impedir a geração.

| Variante | +1% (10) | +5% (3) | +10% (3) | +20% (8) |
|---|---:|---:|---:|---:|
| 320 | 750 | 736 | 736 | 787 |
| 384 | 608 | 619 | 641 | 669 |
| 512 | 549 | 585 | 562 | 609 |

A variante de 320 MB usou divisor 416.147 e páginas de 768 bytes. Todas as variantes usaram registros de 8 bytes, com um byte para o quociente do CEP e outro para a máscara. Nenhuma passou em todos os cenários. Os protótipos permanecem experimentais e o [Range v1](range.md) continua como padrão.
