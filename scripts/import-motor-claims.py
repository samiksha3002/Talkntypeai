"""Import only the supplied pleading. No generated legal text; retain native OOXML.
Run: python scripts/import-motor-claims.py <source.docx>
"""
import sys, re, json, zipfile, copy, hashlib, base64, io
from pathlib import Path
from xml.etree import ElementTree as E

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
E.register_namespace('w', W)
q = lambda n: '{'+W+'}'+n
source = Path(sys.argv[1])
z = zipfile.ZipFile(source)
source_xml = z.read('word/document.xml')
namespaces = {}
for _, pair in E.iterparse(io.BytesIO(source_xml), events=['start-ns']):
    namespaces[pair[0]] = pair[1]
    E.register_namespace(*pair)
root = E.fromstring(z.read('word/document.xml'))
body = root.find(q('body'))
children = list(body)
starts = [0,265,315,384,438,509,567,615,683,750,812]
titles = ['Application under Section 166 with verification and cover sheet', 'Affidavit of Legal Heirs', 'Vakalatnama', 'Application for Permission to Appoint Advocate', 'List of Documents', 'Photo Certificate', 'Affidavit cum Declaration', 'Memo of Address', 'Undertaking', 'Affidavit for Jurisdiction']
# Literal source strings only. Different source versions remain distinct fields.
groups = {
 'applicant_1': ['MR WALTER MARCEL COUTINHO','MR.WALTER MARCEL COUTINHO'],
 'applicant_2': ['MRS.LEENA WALTER COUTINHO'],
 'owner': ['MR. MANISH MAHESH SAWANT'],
 'deceased_full': ['LATE  CHRIS MELROY  COUTINHO','Late Chris Melroy Coutinho'],
 'deceased_alias': ['CHRIS WALTER COUTINHO','Late Chris Walter Coutinho','Late  Chris Walter Coutinho'],
 'insurer_full': ['ICICI LOMBARD GENERAL INS. CO. LTD.'],
 'insurer_short': ['ICICI LOMBARD  GEN INS. CO. LTD.'],
 'advocate_1': ['MRS. D.V. ADSUL','MRS. D.V.ADSUL','MRS.D.V.ADSUL'],
 'advocate_2': ['MR. V.S. ADSUL','MR. V.S.ADSUL','MR.V.S  ADSUL'],
 'advocate_2_vakalatnama': ['MR. VIJAY ADSUL'],
 'applicant_address_1': ['A/303, Daisy Tower,'],
 'applicant_address_2': ['Near Hero Honda Showroom , Yashwant'],
 'applicant_address_3': ['Nagar, Virar (West), Thane Virar East,'],
 'applicant_address_4': ['Maharashtra \u2013 401 305'],
 'owner_address_1': ['Near Mani Store, V.M. Road,'],
 'owner_address_2': ['Mahakali Chawl, Nehru Nagar, Vile Parle West,'],
 'owner_address_3': ['Mumbai Maharashtra \u2013 400 056'],
 'owner_address_jurisdiction': ['Near Mani Stores, V.M. Road, Mahakau Chawl , Nehru Nagar, Vile Parle, West, Mumbai Maharashtra \u2013 400 056'],
 'insurer_address_1': ['ICICI Lombard House,'],
 'insurer_address_2': ['414 Veer Savarkar Marg, Near Siddhi Vinayak'],
 'insurer_address_3': ['Temple, Prabhadevi, Mumai \u2013 400 025.'],
 'advocate_address_1': ['4A/406, Dream Society, LBS Road,'],
 'advocate_address_2': ['Bhandup West, Mumbai-400 078.'],
 'advocate_other_address_1': ['3/38, Vishwajyoti Sadan, Senapati'],
 'advocate_other_address_2': ['Bapat Marg, Elphiston Road,'],
 'advocate_other_address_3': ['Mumbai \u2013 400 013.'],
 'advocate_phone': ['9870057340/9870046512'],
 'advocate_email': ['adsulvijay1@gmail.com'],
 'accident_location': ['Bolinj Naka, Opposite Matoshri Niwas, Agashi Road, Bhayander'],
 'jurisdiction_accident_location': ['In front of New Harijan School Road, Sector  13 Airoli, New Mumbai'],
 'police': ['Bolinj  Police Station , Mir Bhayander'],
 'crime_number': ['0659/2026'],
 'hospital_1': ['Sanjeevani Hospital, Virar','Sanjeevani Hospita, Virar','Sanjeevani Hospital'],
 'hospital_2': ['Rural Hospital, Virar'],
 'occupation': ['Service (Hotel Management )'],
 'deceased_marital_status': ['unmarried'],
 'deceased_relation': ['son','Son'],
 'applicant_1_relationship': ['Father'],
 'applicant_2_relationship': ['Mother'],
 'offending_vehicle_type': ['Motor Cycle'],
 'deceased_vehicle_type': ['M/Cycle'],
 'injuries': ['Serious  head and multiple injuries','serious  Head injured'],
 'employer': ['Supporting document'],
 'income_tax': ['Yes'],
 'court_name': ['MOTOR ACCIDENT CLAIMS TRIBUNAL','MOTOR ACCIDENTS CLAIMS TRIBUNAL'],
 'court_jurisdiction': ['GREATER MUMBAI','GREATER   MUMBAI','GRT.'],
 'court_short': ['M.A.C.T.Mumbai.','M.A.C.T. Mumbai','MACT Mumbai','MACT, Mumbai'],
 'place': ['Mira Bhayander','Mumbai','MUMBAI'],
 'father_age': ['68'], 'mother_age': ['63'], 'deceased_age': ['30'],
 'life_expectancy': ['90'], 'interest': ['12%'],
 'claim_words': ['Rupees  One  Lacs  Only'], 'calculated_claim_words': ['Rupees Two Crore  Only'],
 'affirmation_month': ['December','Dec.'],
}
literal = {v:k for k,vs in groups.items() for v in vs}
pattern = re.compile(r'MH-\d{2}-[A-Z]+-\d+|MAH/\d+/\d+|3005/445271437/00/000|\d{2}-\d{2}-\d{4}|06\.00|2,00,00,000|1,00,000|50,000|2026|' + '|'.join((r'(?<!\w)'+re.escape(s)+r'(?!\w)') if s.isdigit() or s in ['son','Son'] else re.escape(s) for s in sorted(literal,key=len,reverse=True)))
dynamic = {'MH-02-GV-5227':'offending_vehicle', 'MH-48-W-7605':'deceased_vehicle', '3005/445271437/00/000':'insurance_policy', '24-06-2026':'insurance_start_date', '23-06-2029':'insurance_end_date', '08-11-2026':'accident_date', '06.00':'accident_time', '1,00,000':'claim_amount', '2,00,00,000':'calculated_compensation', '50,000':'medical_expenses', '2026':'application_year', 'MAH/3774/2007':'advocate_1_registration', 'MAH/3937/2007':'advocate_2_registration'}
all_fields = {}
def key_for(s):
    if s in literal: return literal[s]
    if s not in dynamic:
        kind = 'vehicle' if s.startswith('MH-') else 'registration' if s.startswith('MAH/') else 'policy' if s.startswith('3005/') else 'date' if re.fullmatch(r'\d\d-\d\d-\d{4}',s) else 'amount' if ',' in s else 'year' if s=='2026' else 'time'
        dynamic[s] = kind+'_'+str(1+sum(v.startswith(kind+'_') for v in dynamic.values()))
    return dynamic[s]

out = Path('data/motor-claim'); out.mkdir(exist_ok=True)
catalog=[]; coverage=[]
for index,title in enumerate(titles):
    lo,hi=starts[index:index+2]
    r=copy.deepcopy(root); b=r.find(q('body')); b[:]=copy.deepcopy(children[lo:hi])+[copy.deepcopy(children[-1])]
    fields={}; count=0
    for p in b.iter(q('p')):
        nodes=list(p.iter(q('t'))); original=''.join(n.text or '' for n in nodes)
        offsets=[]; cursor=0
        for n in nodes:
            offsets.append((n,cursor,cursor+len(n.text or ''))); cursor+=len(n.text or '')
        matches=list(pattern.finditer(original))
        for m in reversed(matches):
            key='monthly_income' if m.group()=='1,00,000' and 'P.M.' in original else key_for(m.group())
            if m.group()=='Motor Cycle' and ('MH-48-W-7605' in original[m.end():m.end()+45] or 'deceased' in original[max(0,m.start()-15):m.start()].lower()): key='deceased_vehicle_type'
            token='{{'+key+'}}'; fields[key]=key.replace('_',' ').title(); count+=1
            first=True
            for n,a,e in offsets:
                if a<m.end() and e>m.start():
                    start=max(0,m.start()-a); end=min(e-a,m.end()-a)
                    n.text=(n.text or '')[:start]+(token if first else '')+(n.text or '')[end:]; first=False
        # Restore source substitutions and prove no other characters changed.
        rebuilt=''.join(n.text or '' for n in nodes)
        # Multiple spelling variants intentionally share a case field; compare by
        # replacing tokens with each exact matched source occurrence in order.
        tokens=list(re.finditer(r'\{\{[a-z0-9_]+\}\}',rebuilt))
        restored=rebuilt
        for token,m in reversed(list(zip(tokens,matches))): restored=restored[:token.start()]+m.group()+restored[token.end():]
        assert restored==original, (index,original,restored)
        # Populate blank source form slots without changing any source character.
        slots=[('APPLICATION NO.', 'case_number'),('Dated :','filing_date'),('Dated  :','filing_date'),('DATED :','filing_date'),('Dated:','filing_date'),('Mobile No. No.','applicant_phone')]
        for anchor,key in slots:
            for n in nodes:
                if anchor in (n.text or '') and '{{'+key+'}}' not in ''.join(x.text or '' for x in nodes):
                    n.text=n.text.replace(anchor,anchor+'{{'+key+'}}')
                    fields[key]=key.replace('_',' ').title()
        for n in nodes:
            text=n.text or ''
            text,number=re.subn(r'((?:This|On this) )( +day of)',r'\1{{affirmation_day}}\2',text)
            if number: fields['affirmation_day']='Affirmation Day'
            text,number=re.subn(r'(day of )( +)(?=\{\{application_year\}\})',r'\1{{affirmation_month}}\2',text)
            if number: fields['affirmation_month']='Affirmation Month'
            n.text=text
    def protected_structure(elements):
        container=E.Element('source')
        container[:]=copy.deepcopy(elements)
        for node in container.iter(q('t')): node.text=''
        return E.tostring(container)
    protected=protected_structure(list(b)[:-1])
    assert protected==protected_structure(children[lo:hi]), 'Formatting or structure changed'
    name=f'{index+1:02d}.docx'
    with zipfile.ZipFile(out/name,'w',zipfile.ZIP_DEFLATED) as target:
        for item in z.infolist():
            data=z.read(item.filename)
            if item.filename=='word/document.xml':
                data=E.tostring(r,encoding='unicode')
                end=data.index('>')
                opening=data[:end]
                for prefix,uri in namespaces.items():
                    attr='xmlns'+(':'+prefix if prefix else '')
                    if attr+'=' not in opening: opening+=' '+attr+'="'+uri+'"'
                data=('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+opening+data[end:]).encode()
            if item.filename=='docProps/core.xml': data=b'<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"/>'
            if item.filename.endswith('.rels'):
                data=data.replace(b'mailto:adsulvijay1@gmail.com',b'mailto:{{advocate_email}}' if 'advocate_email' in fields else b'mailto:')
            target.writestr(copy.copy(item),data)
    template={'_id':f'aca10000000000000000{index+1:04x}','title':title,'category':'Motor Accident and Claim','nativeFile':name,'fields':fields,'templateBody':'Native source document','sourceRange':[lo,hi]}
    catalog.append(template); coverage.append({'title':title,'bodyRange':[lo,hi],'fieldOccurrences':count,'textRoundTrip':'passed','formattingStructure':'passed','protectedStructureSHA256':hashlib.sha256(protected).hexdigest()})
assert starts[0]==0 and starts[-1]==len(children)-1
(out/'catalog.json').write_text(json.dumps(catalog,indent=2),encoding='utf-8')
(out/'verification.json').write_text(json.dumps({'sourceSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),'storedSourcePages':31,'bodyElements':len(children),'coverage':coverage,'allBodyElementsIncluded':True},indent=2),encoding='utf-8')
print(f'Imported {len(catalog)} drafts; all {len(children)} body elements accounted for; exact source text round trips passed.')

