# Separar a base de consulta do histórico de decisões

A base SQLite interna reunirá os CEPs considerados vigentes, de todos os tipos, com os atributos confiáveis disponíveis e o catálogo de contagens. Bancos SQLite auxiliares preservarão a procedência, as divergências, os registros duvidosos, as mudanças e as justificativas para que agentes futuros possam retomar o trabalho sem reler as fontes completas nem depender da memória de conversas.
