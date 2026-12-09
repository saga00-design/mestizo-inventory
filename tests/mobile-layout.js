// Isolated browser regression test: real application CSS, synthetic cards, no Firebase.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
const img='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="186" height="279"><rect width="186" height="279" fill="#d1a384"/></svg>');
const cards=[
 '<article class="card product"><div class="product-image"><img src="'+img+'"></div><div class="product-body"><div class="eyebrow">Bar utensils</div><h2>Set of shakers</h2><p>Stock count: <strong>3</strong></p><p>2026-12-02</p><div class="actions"><button>Edit</button><button class="quiet">Delete item</button></div></div></article>',
 '<article class="card product"><div class="product-image"><img src="'+img+'"></div><div class="product-body"><div class="eyebrow">Glassware and kitchen equipment</div><h2>Extra large long product name</h2><p>Stock count: 10</p><div class="count-entry"><span>Quantity</span><div class="count-stepper"><div class="count-stepper-main"><button>−</button><input value="10.5"><button>+</button></div><div class="count-stepper-fraction"><button>− 0.5</button><button>+ 0.5</button></div></div></div><div class="actions"><button>Confirm zero</button></div></div></article>',
 '<article class="card product"><div class="product-image"><div class="photo-placeholder"><span>No photo</span></div></div><div class="product-body"><h2>Item without a photo</h2><div class="actions"><button>Edit</button></div></div></article>'
];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
 for(const width of [280,320,360,390,412,540,639,640,1024]){
  const page=await browser.newPage({viewport:{width,height:850}});
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><main><div class="product-grid">'+cards.join('')+'</div></main>');
  const result=await page.locator('.product').evaluateAll(items=>items.map(item=>{
   const r=item.getBoundingClientRect(),image=item.querySelector('.product-image').getBoundingClientRect(),body=item.querySelector('.product-body').getBoundingClientRect(),picture=item.querySelector('.product-image>img')?.getBoundingClientRect();
   return {cardRight:r.right,imageRight:image.right,imageBottom:image.bottom,bodyLeft:body.left,bodyTop:body.top,bodyRight:body.right,imageRatio:image.width/image.height,pictureRight:picture?.right};
  }));
  for(const row of result){
   assert.ok(row.imageRight<=row.cardRight+1,'image outside card at '+width);
   assert.ok(row.bodyRight<=row.cardRight+1,'details outside card at '+width);
   if(width<640){assert.ok(row.imageRight<=row.bodyLeft+1,'photo overlaps details at '+width);assert.ok(Math.abs(row.imageRatio-2/3)<.02,'portrait ratio at '+width);if(row.pictureRight!==undefined)assert.ok(row.pictureRight<=row.bodyLeft+1,'photo spills over at '+width);}
   else assert.ok(row.imageBottom<=row.bodyTop+1,'desktop photo overlaps details at '+width);
  }
  await page.close();
 }
 console.log('Product cards passed at 9 mobile and desktop viewport widths.');
}finally{await browser.close();}
