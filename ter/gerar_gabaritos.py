"""Gera ter/ters.js: posição dos campos de cada TER em branco (ter/*.pdf).

Os campos são localizados pelos rótulos do próprio PDF ("Eu,", "Local", "Nome do paciente", "CRM"...),
então um TER novo com a mesma estrutura entra só acrescentando uma linha em TERS abaixo.
Uso: python3 ter/gerar_gabaritos.py
"""
import json, re, pdfplumber

# arquivo -> palavras do nome do protocolo (como vem da SESA-PR) que usam este TER
TERS = {
    'dislipidemia': {'titulo': 'TER Dislipidemia', 'protocolos': ['dislipidemia']},
    'dm2':          {'titulo': 'TER Diabete Melito tipo 2 (dapagliflozina)', 'protocolos': ['diabete melito tipo 2']},
    'ic':           {'titulo': 'TER Insuficiência cardíaca (FEr)', 'protocolos': ['insuficiencia cardiaca']},
    'drc':          {'titulo': 'TER Doença renal crônica', 'protocolos': ['doenca renal cronica']},
    'clopidogrel':  {'titulo': 'TER Clopidogrel', 'protocolos': ['antiplaquetaria']},
    'asma':         {'titulo': 'TER Asma', 'protocolos': ['asma']},
    'prsdor':       {'titulo': 'TER Programa Paraná Sem Dor (codeína, morfina, metadona, gabapentina)', 'protocolos': ['parana sem dor']},
    'alzheimer':    {'titulo': 'TER Doença de Alzheimer', 'protocolos': ['alzheimer']},
    'oxibutinina':  {'titulo': 'TER Oxibutinina (Nota Técnica)', 'protocolos': ['oxibutinina']},
}


def linhas(pg):
    return pg.extract_text_lines(return_chars=False)


def palavras(pg):
    return pg.extract_words(keep_blank_chars=False, use_text_flow=True)


def campo(page, x, base, maxw, size=9):
    return {'p': page, 'x': round(x, 1), 'y': round(base, 1), 'w': round(maxw, 1), 's': size}


def gabarito(nome):
    out = {'arquivo': nome + '.pdf', 'campos': {}}
    with pdfplumber.open('ter/%s.pdf' % nome) as pdf:
        for pi, pg in enumerate(pdf.pages):
            H, W = pg.height, pg.width
            ws = palavras(pg)
            direita = max(w['x1'] for w in ws)  # margem direita do texto
            def base(w):
                return H - w['bottom'] + 1.5    # linha de base em coordenadas PDF
            def add(k, c):
                out['campos'].setdefault(k, c)
            for i, w in enumerate(ws):
                t = w['text']
                nxt = ws[i + 1] if i + 1 < len(ws) else None
                mesma = lambda o: o and abs(o['top'] - w['top']) < 4
                # "Eu,____" (paciente) — o traço pode vir grudado em "Eu,"
                if t.startswith('Eu,'):
                    if '_' in t:
                        x0 = w['x0'] + (w['x1'] - w['x0']) * 3 / len(t) + 2; x1 = w['x1']
                    else:
                        x0 = nxt['x0'] + 2; x1 = nxt['x1']
                    add('paciente_eu', campo(pi, x0, base(w) + 2, x1 - x0 - 4, 10))
                # linha do médico: "____ (nome do médico" ou "médico ____ (nome"
                linha_txt = ' '.join(o['text'] for o in ws if abs(o['top'] - w['top']) < 4)
                mm = re.match(r'^m[ée]dico(_{10,})$', t)
                if mm and not out['campos'].get('medico_linha'):
                    xi = w['x0'] + (w['x1'] - w['x0']) * mm.start(1) / len(t) + 2
                    add('medico_linha', campo(pi, xi, base(w) + 2, w['x1'] - xi - 2, 10))
                if re.match(r'^_{10,}', t) and not out['campos'].get('medico_linha') and 'paciente' not in linha_txt and not linha_txt.startswith('Eu,'):
                    resto = [o for o in ws if abs(o['top'] - w['top']) < 4 and o['x0'] > w['x0']]
                    m = re.match(r'^_+', t)
                    if '(nome' in t:  # traço grudado em "(nome do médico"
                        x1 = w['x0'] + (w['x1'] - w['x0']) * m.end() / len(t)
                        add('medico_linha', campo(pi, w['x0'] + 2, base(w) + 2, x1 - w['x0'] - 4, 10))
                    elif any(o['text'].startswith('(nome') for o in resto) or (
                            not resto and any(0 < o['top'] - w['top'] < 18 and o['text'].startswith('(nome') and 'dico' in ' '.join(x['text'] for x in ws if abs(x['top'] - o['top']) < 4) for o in ws)):
                        add('medico_linha', campo(pi, w['x0'] + 2, base(w) + 2, w['x1'] - w['x0'] - 4, 10))
            # linha "( ) codeína ( ) morfina ( ) metadona ( ) gabapentina": posição do X de cada medicamento
            for i, w in enumerate(ws):
                nome = re.sub(r'[^a-z]', '', w['text'].lower().replace('í', 'i'))
                if nome in ('codeina', 'morfina', 'metadona', 'gabapentina') and i >= 2 and ws[i - 2]['text'] == '(' and ws[i - 1]['text'] == ')':
                    ab, fe = ws[i - 2], ws[i - 1]
                    if abs(ab['top'] - w['top']) < 4:
                        add('chk_' + nome, campo(pi, ab['x1'] + (fe['x0'] - ab['x1'] - 5.3) / 2, H - w['bottom'] + 2.2, 7, 8))
            # "Autorizo ... anonimato. ( ) Sim ( ) Não": posição do X no "Não" (o usuário marca sempre Não)
            for i, w in enumerate(ws):
                if w['text'].startswith('Não') and i >= 5 and ws[i - 2]['text'] == '(' and ws[i - 1]['text'] == ')' \
                        and ws[i - 3]['text'].startswith('Sim') and 'autoriza_nao' not in out['campos']:
                    ab, fe = ws[i - 2], ws[i - 1]
                    add('autoriza_nao', campo(pi, ab['x1'] + (fe['x0'] - ab['x1'] - 5.3) / 2, H - w['bottom'] + 2.2, 7, 8))
            # quadro final: rótulos
            for l in linhas(pg):
                t, lb = l['text'], H - l['bottom'] + 1.5
                lw = [o for o in ws if abs(o['top'] - l['top']) < 4]
                def fim(rot):
                    o = next((o for o in lw if o['text'].rstrip(':') == rot), None)
                    return o['x1'] + 4 if o else None
                def ini(rot):
                    o = next((o for o in lw if o['text'].rstrip(':') == rot), None)
                    return o['x0'] if o else None
                if re.match(r'^Local', t):
                    xl = fim('Local'); xd = ini('Data')
                    if xd and xd - xl < 30:  # "Local: Data:" colados: escreve "cidade, data" depois de "Data:"
                        add('local', campo(pi, fim('Data'), lb, direita - fim('Data') - 8)); out['localData'] = True
                    else:
                        add('local', campo(pi, xl, lb, (xd or direita) - xl - 8))
                        if xd: add('data', campo(pi, fim('Data'), lb, 90))
                elif re.match(r'^Data:?$', t.strip()) and 'data' not in out['campos']:
                    add('data', campo(pi, l['x1'] + 4, lb, 120))
                elif t.startswith('Nome do paciente'):
                    add('nome', campo(pi, l['x1'] + 4, lb, direita - l['x1'] - 8))
                elif t.startswith('Cartão Nacional'):
                    add('cns', campo(pi, l['x1'] + 4, lb, direita - l['x1'] - 8))
                elif t.startswith('Nome do responsável'):
                    add('responsavel', campo(pi, l['x1'] + 4, lb, direita - l['x1'] - 8))
                elif t.startswith('Médico responsável'):
                    xm = fim('responsável'); xc = ini('CRM'); xu = ini('UF')
                    if (xc or direita) - xm < 90:  # pouco espaço até "CRM": nome na linha de baixo
                        add('medico', campo(pi, l['x0'], lb - 13, 300))
                    else:
                        add('medico', campo(pi, xm, lb, (xc or direita) - xm - 6))
                    if xc: add('crm', campo(pi, fim('CRM'), lb, (xu or direita) - fim('CRM') - 6))
                    if xu: add('uf', campo(pi, fim('UF'), lb, 30))
                elif 'data_medico' not in out['campos'] and any(re.match(r'^Data:_{3,}', o['text']) for o in lw) and not t.strip().startswith('Data:'):
                    o = next(o for o in lw if re.match(r'^Data:_{3,}', o['text']))
                    add('data_medico', campo(pi, o['x0'] + (o['x1'] - o['x0']) * 5 / len(o['text']) + 2, lb + 2, 90))
                elif re.match(r'^Data:?\s*_{5,}', t.strip()):
                    o = lw[0]; xx = o['x0'] + (o['x1'] - o['x0']) * 5 / len(o['text']) + 2 if '_' in o['text'] else o['x1'] + 2
                    add('data_medico', campo(pi, xx, lb + 2, 90))
    return out


# TERs digitalizados (imagem, sem texto pesquisável): posições medidas sobre a página (coordenadas PDF)
def _c(p, x, y, w, s=9): return {'p': p, 'x': x, 'y': y, 'w': w, 's': s}
H_EPI = 842
EPI_MEDS = [('acido valproico', 313), ('carbamazepina', 324.3), ('clobazam', 336.7), ('clonazepam', 347.3), ('etossuximida', 362),
            ('fenitoina', 372.7), ('fenobarbital', 384), ('gabapentina', 399.3), ('levetiracetam', 411.3), ('lamotrigina', 422),
            ('topiramato', 436.7), ('primidona', 448), ('vigabatrina', 460.7)]
MANUAIS = {
    'epilepsia': {'titulo': 'TER Epilepsia', 'protocolos': ['epilepsia'], 'arquivo': 'epilepsia.pdf', 'campos': dict({
        'paciente_eu': _c(0, 106, H_EPI - 273, 230, 10), 'medico_linha': _c(0, 66, H_EPI - 348.5, 165, 10),
        'local': _c(1, 96, H_EPI - 489, 175), 'data': _c(1, 280, H_EPI - 491.5, 120), 'nome': _c(1, 152, H_EPI - 503, 310),
        'cns': _c(1, 183, H_EPI - 517, 280), 'responsavel': _c(1, 190, H_EPI - 529, 270), 'medico': _c(1, 157, H_EPI - 593, 200),
        'crm': _c(1, 366, H_EPI - 595.5, 15.5, 7), 'uf': _c(1, 402, H_EPI - 595.5, 20, 8.5), 'data_medico': _c(1, 268, H_EPI - 648, 90),
        'autoriza_nao': _c(1, 356.35, H_EPI - 291.6, 7, 8)},
        **{'chk_' + n.replace(' ', '_'): _c(1, 105 - (y - 313) * 0.022 - 2.65, H_EPI - (y + 2.9), 7, 8) for n, y in EPI_MEDS})},
}

res = {}
for k, v in TERS.items():
    g = gabarito(k); g.update(v); res[k] = g
    faltam = [c for c in ['paciente_eu', 'medico_linha', 'local', 'data', 'nome', 'cns', 'responsavel', 'medico', 'crm', 'uf', 'data_medico'] if c not in g['campos']]
    print(k, len(g['campos']), 'campos', ('FALTAM: ' + ', '.join(faltam)) if faltam else 'ok')
res.update(MANUAIS)
for k in MANUAIS: print(k, len(MANUAIS[k]['campos']), 'campos (manual)')
open('ter/ters.js', 'w', encoding='utf-8').write(
    '// Gerado por ter/gerar_gabaritos.py — posição dos campos de cada TER (coordenadas PDF, origem embaixo à esquerda).\n'
    'window.TERS=' + json.dumps(res, ensure_ascii=False) + ';\n')
