const errorLabels={
 'not-allowed':'Brak dostępu do mikrofonu. Włącz go w ustawieniach systemu.',
 'service-not-allowed':'Usługa rozpoznawania mowy jest wyłączona.',
 'audio-capture':'Nie znaleziono działającego mikrofonu.',
 'network':'Rozpoznawanie mowy wymaga obecnie połączenia z internetem.',
 'no-speech':'Nie wykryto mowy. Spróbuj ponownie.',
 'language-not-supported':'Język polski nie jest dostępny w usłudze rozpoznawania.',
 aborted:''
}

const COMMANDS=[
 [/(^|\s+)przecinek(?=\s|$)/gi,','],
 [/(^|\s+)kropka(?=\s|$)/gi,'.'],
 [/(^|\s+)dwukropek(?=\s|$)/gi,':'],
 [/(^|\s+)znak zapytania(?=\s|$)/gi,'?'],
 [/(^|\s+)(?:nowa linia|nowy wiersz)(?=\s|$)/gi,'\n']
]

// Komendy działają także na początku fragmentu (np. druga sesja dyktowania zaczęta od „nowa linia”).
// Obcinamy tylko spacje — znak nowej linii wypowiedziany na końcu zostaje.
function formatVoiceTranscript(value=''){
 let text=String(value)
 for(const [pattern,mark] of COMMANDS)text=text.replace(pattern,mark)
 return text
  .replace(/[ \t]+\n/g,'\n')
  .replace(/\n[ \t]+/g,'\n')
  .replace(/[ \t]{2,}/g,' ')
  .replace(/^[ \t]+|[ \t]+$/g,'')
}

const capitalize=value=>value.replace(/^\p{Ll}/u,letter=>letter.toUpperCase())

// Dokleja podyktowany fragment do treści pola. Nie usuwa Entera wpisanego przed dyktowaniem,
// a interpunkcję z początku fragmentu („przecinek …”) dokleja bez spacji.
function joinVoiceText(base='',transcript=''){
 const left=String(base||'').replace(/[ \t]+$/,''),right=formatVoiceTranscript(transcript)
 if(!right)return left
 if(!left.trim())return capitalize(right.replace(/^[\s,.:;?!]+/,''))
 if(/^[,.:;?!\n]/.test(right)||left.endsWith('\n'))return `${left}${right}`
 return `${left} ${right}`
}

function collectSpeechResults(results=[]){
 let transcript='',final=true
 for(let index=0;index<results.length;index++){
  const result=results[index],part=result?.[0]?.transcript||''
  if(part)transcript+=`${transcript?' ':''}${part}`
  if(!result?.isFinal)final=false
 }
 return{transcript:formatVoiceTranscript(transcript),final}
}

function speechErrorMessage(code='unknown'){
 return Object.prototype.hasOwnProperty.call(errorLabels,code)?errorLabels[code]:'Nie udało się rozpoznać mowy. Spróbuj ponownie.'
}

export{collectSpeechResults,formatVoiceTranscript,joinVoiceText,speechErrorMessage}
