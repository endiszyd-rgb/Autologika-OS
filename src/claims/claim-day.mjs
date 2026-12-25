export function claimDay(value,parse){
 if(!value)return ''
 const text=String(value),time=text.length>10?new Date(parse(text)):null
 if(!time||Number.isNaN(time.getTime()))return text.slice(0,10).split('-').reverse().join('.')
 const two=n=>String(n).padStart(2,'0');return `${two(time.getDate())}.${two(time.getMonth()+1)}.${time.getFullYear()}`
}
