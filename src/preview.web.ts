document.title = 'DoraPocket · 手机预览'
const css = document.createElement('style')
css.textContent = `
  body {background:radial-gradient(ellipse at 48% 30%,#fff,#e5f0fc 82%);display:grid;place-items:center;margin:0;height:100dvh}
  #root {width:100vw;height:100dvh;overflow:hidden;isolation:isolate}
  @media(min-width:520px){
    #root {width:412px;height:min(884px,calc(100dvh - 32px));border-radius:36px;box-shadow:0 20px 58px #17436a26,0 0 0 5px white}
    body > div:not(#root):has([aria-modal="true"]) {max-width:412px;margin:auto}
  }
  * {scrollbar-width:none}
  canvas {display:block}
`
document.head.appendChild(css)
export {}
