// Avaliação inicial do programa de Obesidade: formulário próprio, sem escore (esboço da Dra. Bartira, v1.0, seção 3).
// Linguagem simples, sem siglas. Respostas positivas abrem detalhes. Campos de texto são sempre opcionais.

export type Campo =
  | { k: string; tipo: 'texto'; rotulo: string; dica?: string; linhas?: number }
  | { k: string; tipo: 'numero'; rotulo: string; sufixo?: string }
  | { k: string; tipo: 'escolha'; rotulo: string; opcoes: string[] }
  | { k: string; tipo: 'varias'; rotulo: string; opcoes: string[] }
  | { k: string; tipo: 'simnao'; rotulo: string }

export type CampoCond = Campo & { se?: { k: string; em: string[] } }
export type Secao = { k: string; titulo: string; tempo: string; acolhimento?: boolean; campos: CampoCond[] }
export type Respostas = Record<string, Record<string, string | string[] | number | null>>

const FREQ = ['Nunca', 'Às vezes', 'Muitas vezes']

export const SECOES: Secao[] = [
  { k: 'contato', titulo: 'Como falar com você', tempo: 'cerca de 1 minuto', campos: [
    { k: 'canal', tipo: 'escolha', rotulo: 'Qual a melhor forma de a equipe falar com você?', opcoes: ['WhatsApp', 'Ligação', 'E-mail'] },
    { k: 'horario', tipo: 'escolha', rotulo: 'Melhor horário', opcoes: ['Manhã', 'Tarde', 'Noite', 'Qualquer horário'] },
  ] },
  { k: 'objetivos', titulo: 'O que você espera', tempo: 'cerca de 2 minutos', campos: [
    { k: 'melhorar', tipo: 'texto', rotulo: 'O que você espera melhorar com o acompanhamento?' },
    { k: 'atividades', tipo: 'texto', rotulo: 'Quais atividades gostaria de voltar a fazer?' },
    { k: 'dificuldade', tipo: 'texto', rotulo: 'Qual é sua principal dificuldade hoje?' },
  ] },
  { k: 'peso', titulo: 'Sua história com o peso', tempo: 'cerca de 3 minutos', campos: [
    { k: 'inicio', tipo: 'escolha', rotulo: 'Quando começou o ganho de peso?', opcoes: ['Na infância', 'Na adolescência', 'Na vida adulta', 'Depois de uma gestação', 'Na menopausa', 'Depois de um acontecimento importante', 'Não sei dizer'] },
    { k: 'maior', tipo: 'numero', rotulo: 'Maior peso na vida adulta', sufixo: 'kg' },
    { k: 'menor', tipo: 'numero', rotulo: 'Menor peso na vida adulta', sufixo: 'kg' },
    { k: 'mudanca', tipo: 'simnao', rotulo: 'Seu peso mudou muito nos últimos meses?' },
    { k: 'mudanca_det', tipo: 'texto', rotulo: 'Conte o que mudou', se: { k: 'mudanca', em: ['sim'] } },
    { k: 'tratamentos', tipo: 'varias', rotulo: 'O que você já fez para tratar o peso?', opcoes: ['Dieta com nutricionista', 'Dieta por conta própria', 'Remédios', 'Acompanhamento psicológico', 'Atividade física orientada', 'Cirurgia bariátrica', 'Nenhum'] },
    { k: 'resultado', tipo: 'texto', rotulo: 'Como foi o resultado? Houve reganho?', se: { k: 'tratamentos', em: ['Dieta com nutricionista', 'Dieta por conta própria', 'Remédios', 'Acompanhamento psicológico', 'Atividade física orientada', 'Cirurgia bariátrica'] } },
    { k: 'bariatrica_ano', tipo: 'numero', rotulo: 'Em que ano foi a cirurgia?', se: { k: 'tratamentos', em: ['Cirurgia bariátrica'] } },
  ] },
  { k: 'saude', titulo: 'Sua saúde', tempo: 'cerca de 2 minutos', campos: [
    { k: 'diagnosticos', tipo: 'varias', rotulo: 'Algum médico já disse que você tem:', opcoes: ['Diabetes', 'Pré-diabetes', 'Pressão alta', 'Colesterol ou triglicérides alto', 'Doença do coração', 'Doença nos rins', 'Gordura no fígado', 'Apneia do sono', 'Dor ou desgaste nas articulações', 'Nenhum destes'] },
    { k: 'outros', tipo: 'texto', rotulo: 'Outros problemas de saúde' },
    { k: 'limitacao', tipo: 'simnao', rotulo: 'Tem alguma dor ou limitação para se movimentar?' },
    { k: 'limitacao_det', tipo: 'texto', rotulo: 'Conte qual', se: { k: 'limitacao', em: ['sim'] } },
    { k: 'cirurgias', tipo: 'texto', rotulo: 'Cirurgias que já fez' },
    { k: 'cigarro', tipo: 'escolha', rotulo: 'Cigarro', opcoes: ['Nunca fumei', 'Parei de fumar', 'Fumo'] },
    { k: 'alcool', tipo: 'escolha', rotulo: 'Bebida alcoólica', opcoes: ['Não bebo', 'Às vezes', 'Toda semana', 'Quase todo dia'] },
  ] },
  { k: 'medicamentos', titulo: 'Remédios e alergias', tempo: 'cerca de 2 minutos', campos: [
    { k: 'lista', tipo: 'texto', rotulo: 'Remédios e suplementos que você usa: nome, dose e quantas vezes por dia', linhas: 4, dica: 'Se preferir, traga as receitas ou as caixas na consulta' },
    { k: 'alergia', tipo: 'simnao', rotulo: 'Tem alergia a algum remédio ou alimento?' },
    { k: 'alergia_det', tipo: 'texto', rotulo: 'Quais?', se: { k: 'alergia', em: ['sim'] } },
  ] },
  { k: 'alimentacao', titulo: 'Sua alimentação', tempo: 'cerca de 3 minutos', acolhimento: true, campos: [
    { k: 'refeicoes', tipo: 'escolha', rotulo: 'Quantas refeições você faz por dia?', opcoes: ['1 ou 2', '3', '4 ou 5', '6 ou mais', 'Varia muito'] },
    { k: 'fome', tipo: 'escolha', rotulo: 'Com que frequência sente muita fome?', opcoes: FREQ },
    { k: 'controle', tipo: 'simnao', rotulo: 'Já sentiu que não conseguia parar ou controlar o que comia?' },
    { k: 'controle_freq', tipo: 'escolha', rotulo: 'Com que frequência isso acontece?', opcoes: ['Menos de uma vez por mês', 'Algumas vezes por mês', 'Toda semana', 'Quase todo dia'], se: { k: 'controle', em: ['sim'] } },
    { k: 'emocional', tipo: 'escolha', rotulo: 'Come por ansiedade, tristeza, estresse ou tédio?', opcoes: FREQ },
    { k: 'culpa', tipo: 'escolha', rotulo: 'Sente culpa depois de comer?', opcoes: FREQ },
    { k: 'restricao', tipo: 'escolha', rotulo: 'Fica muitas horas sem comer ou corta alimentos de forma muito rígida?', opcoes: FREQ },
    { k: 'compensacao', tipo: 'simnao', rotulo: 'Já provocou vômito ou usou laxante ou diurético para compensar o que comeu ou controlar o peso?' },
  ] },
  { k: 'rotina', titulo: 'Sua rotina', tempo: 'cerca de 2 minutos', campos: [
    { k: 'trabalho', tipo: 'texto', rotulo: 'Como é seu trabalho e seus horários?' },
    { k: 'sentado', tipo: 'numero', rotulo: 'Quantas horas por dia você fica na cadeira ou no sofá?', sufixo: 'horas' },
    { k: 'sono', tipo: 'numero', rotulo: 'Quantas horas dorme por noite?', sufixo: 'horas' },
    { k: 'movimento', tipo: 'texto', rotulo: 'Que movimento ou atividade física faz hoje?' },
    { k: 'apoio', tipo: 'escolha', rotulo: 'Tem apoio da família ou de amigos para cuidar da saúde?', opcoes: ['Sim', 'Em parte', 'Não'] },
    { k: 'barreiras', tipo: 'varias', rotulo: 'O que atrapalha hoje?', opcoes: ['Falta de tempo', 'Dinheiro', 'Acesso a alimentos', 'Acesso a remédios', 'Cansaço', 'Dor', 'Nada disso'] },
  ] },
  { k: 'sintomas', titulo: 'Sintomas', tempo: 'cerca de 2 minutos', campos: [
    { k: 'falta_ar', tipo: 'escolha', rotulo: 'Sente falta de ar?', opcoes: ['Não', 'Em esforços', 'Também em repouso'] },
    { k: 'lista', tipo: 'varias', rotulo: 'Marque o que acontece com você', opcoes: ['Ronco', 'Alguém já viu você parar de respirar dormindo', 'Sono durante o dia', 'Cansaço', 'Dor no corpo', 'Intestino preso', 'Intestino solto', 'Nenhum destes'] },
    { k: 'detalhe', tipo: 'texto', rotulo: 'Quando começou e quanto atrapalha seu dia?', se: { k: 'lista', em: ['Ronco', 'Alguém já viu você parar de respirar dormindo', 'Sono durante o dia', 'Cansaço', 'Dor no corpo', 'Intestino preso', 'Intestino solto'] } },
  ] },
  { k: 'especial', titulo: 'Para finalizar', tempo: 'cerca de 1 minuto', campos: [
    { k: 'gestacao', tipo: 'escolha', rotulo: 'Gestação e amamentação', opcoes: ['Não se aplica', 'Estou grávida', 'Estou amamentando', 'Pretendo engravidar'] },
    { k: 'acessibilidade', tipo: 'texto', rotulo: 'Precisa de algum apoio para usar o app ou ir às consultas?' },
  ] },
]

export function visivel(c: CampoCond, r: Record<string, unknown> | undefined) {
  if (!c.se) return true
  const v = r?.[c.se.k]
  return Array.isArray(v) ? v.some(x => c.se!.em.includes(x)) : c.se.em.includes(String(v ?? ''))
}

export function textoResposta(v: unknown) {
  if (v == null || v === '') return null
  if (Array.isArray(v)) return v.length ? v.join(', ') : null
  if (v === 'sim') return 'Sim'
  if (v === 'nao') return 'Não'
  return String(v)
}

export type Avaliacao = {
  id: string; patient_id: string; enrollment_id: string | null; answers: Respostas; step: number
  filled_by: 'paciente' | 'familiar' | 'equipe'; helper_name: string | null; status: 'em_andamento' | 'enviada'; kind?: 'inicial' | 'completa'
  updated_at: string; submitted_at: string | null; reviewed_at: string | null
}

export const ACOLHIMENTO = 'Não existem respostas certas ou erradas. Essas perguntas ajudam a equipe a cuidar de você por inteiro.'
