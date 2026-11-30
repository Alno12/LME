// Medicamento -> CIDs aceitos no PCDT. Cada grupo lista os prefixos de nome (sem acento,
// minúsculas) dos medicamentos do CEAF e os CIDs com o diagnóstico para o campo 10.
// Para acrescentar um protocolo, copie um bloco e ajuste "meds" e "cids".
window.PCDT = [
  {
    protocolo: 'Dislipidemia (Portaria Conjunta SAS/SCTIE nº 8/2019)',
    meds: ['atorvastatina', 'pravastatina', 'fluvastatina', 'lovastatina', 'ciprofibrato',
           'bezafibrato', 'fenofibrato', 'genfibrozila', 'acido nicotinico'],
    cids: [
      ['E78.0', 'HIPERCOLESTEROLEMIA PURA'],
      ['E78.1', 'HIPERGLICERIDEMIA PURA'],
      ['E78.2', 'HIPERLIPIDEMIA MISTA'],
      ['E78.3', 'HIPERQUILOMICRONEMIA'],
      ['E78.4', 'OUTRAS HIPERLIPIDEMIAS'],
      ['E78.5', 'HIPERLIPIDEMIA NÃO ESPECIFICADA'],
      ['E78.6', 'DEFICIÊNCIAS DE LIPOPROTEÍNAS'],
      ['E78.8', 'OUTROS DISTÚRBIOS DO METABOLISMO DE LIPOPROTEÍNAS']
    ]
  },
  {
    protocolo: 'Diabete melito tipo 2',
    meds: ['dapagliflozina'],
    cids: [
      ['E11.0', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMA'],
      ['E11.1', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM CETOACIDOSE'],
      ['E11.2', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMPLICAÇÕES RENAIS'],
      ['E11.3', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMPLICAÇÕES OFTÁLMICAS'],
      ['E11.4', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMPLICAÇÕES NEUROLÓGICAS'],
      ['E11.5', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMPLICAÇÕES CIRCULATÓRIAS PERIFÉRICAS'],
      ['E11.6', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM OUTRAS COMPLICAÇÕES ESPECIFICADAS'],
      ['E11.7', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMPLICAÇÕES MÚLTIPLAS'],
      ['E11.8', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - COM COMPLICAÇÕES NÃO ESPECIFICADAS'],
      ['E11.9', 'DIABETES MELLITUS NÃO-INSULINO-DEPENDENTE - SEM COMPLICAÇÕES']
    ]
  }
];
