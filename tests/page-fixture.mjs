import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

export const address='https://mydtu.duytan.edu.vn/sites/index.aspx?p=home_registeredall&semesterid=96&yearid=94';
const helper=readFileSync('extension/form.js','utf8');

export function pageFixture(sendMessage=async()=>{}) {
  const listeners={}, observers=new Set();
  const visible={getClientRects(){return this.hidden?[]:[{}];}};
  const page={
    clicks:0,navigations:[],inputs:[],labels:[],links:[],observers,listeners,
    link(href=address,extra={}) {
      const link={...visible,innerText:'Đăng ký Lớp',href,hasAttribute:()=>false,
        matches:()=>false,click:()=>page.clicks++,...extra};
      page.links.push(link);
      return link;
    },
    field(text,extra={}) {
      const input={...visible,closest:()=>null,matches:q=>q===':disabled'&&input.disabled,...extra};
      const label={...visible,textContent:text,childElementCount:0,nextElementSibling:{contains:el=>el===input}};
      page.labels.push(label);
      page.inputs.push(input);
      return input;
    },
    mutate(){for(const o of observers)o.callback();},
    run(func,...args) {
      context.args=args;
      return runInContext('('+func.toString()+')(...args)',context,{timeout:1000});
    }
  };
  const events={
    addEventListener:(name,fn)=>listeners[name]=fn,
    removeEventListener:(name,fn)=>{ if(listeners[name]===fn)delete listeners[name]; }
  };
  const document=page.document={
    ...events,readyState:'complete',body:{innerText:'Bạn không được phép Đăng ký Lớp'},
    images:[],passwords:[],querySelector:()=>null,
    querySelectorAll(q) {
      if(q==='input[type="password"]')return this.passwords;
      if(q.startsWith('input'))return page.inputs;
      if(q.startsWith('label'))return page.labels;
      if(q==='a[href]')return page.links;
      return [];
    }
  };
  const context=page.context=createContext({
    location:Object.assign(new URL(address),{replace:url=>page.navigations.push(url)}),
    URL,document,window:events,performance:{getEntriesByType:()=>[{responseStatus:page.http || 200}]},
    getComputedStyle:()=>({visibility:'visible'}),
    chrome:{runtime:{id:'test',sendMessage}},
    MutationObserver:class {
      constructor(callback){this.callback=callback;}
      observe(){observers.add(this);}
      disconnect(){observers.delete(this);}
    }
  });
  page.install=()=>runInContext(helper,context);
  page.install();
  page.link();
  return page;
}
