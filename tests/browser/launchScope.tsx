import React from "../../web/node_modules/react";
import { createRoot } from "../../web/node_modules/react-dom/client";
import { LaunchWorkspace } from "../../web/src/LaunchWorkspace";
import flow from "../../kernel/flow/flow.json";

const workflow = flow.steps.workflow_select;
const workflows = workflow.new_order_choices.map(key => ({
  key,
  label: workflow.choice_answers[key as keyof typeof workflow.choice_answers][0],
}));

const repositories = ["order-service", "order-web", "payment-service", "inventory-service", "notification-service", "customer-service", "order-sdk", "order-jobs"]
  .map(name => `https://codehub.example.test/commerce/order-platform/${name}.git`);
const stacks = ["TypeScript", "Java", "Python", "Go", "C++", "Rust", "React", "Vue", "Spring Boot", "PostgreSQL", "Redis", "Kotlin"]
  .map((name, index) => ({ id: `stack-${index}`, name, enabled: true }));
const people = ["陈明", "林晓", "王晨", "李悦", "周宁", "赵敏", "吴桐", "郑欣", "孙浩", "何静", "许洋", "罗琪", "宋澄", "梁悦", "沈言", "叶涵", "陆鸣", "徐安"]
  .map((display_name, index) => ({ username: `dev${index}`, display_name, ready: index !== 17, missing: index === 17 ? ["Git 凭据"] : [] }));
const preview = new URLSearchParams(location.search).has("preview");
const draftKey = "mae-flow:launch:draft:owner";
localStorage.setItem(draftKey, JSON.stringify({ version: 1, title: "订单支持分批发货与进度通知", requirement: "订单可按库存分批发货，每次发货通知客户；在订单详情展示各批次状态。\n\n验收：部分发货不关闭订单，全部发货后更新状态，重复回调不得重复通知。", businessModuleId: "", supplementalRepos: [], updatedAt: new Date().toISOString() }));
let created: any, closed = 0;
const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const path = String(input), body = init?.body ? JSON.parse(String(init.body)) : undefined;
  let value: unknown;
  if (path === "/launch-options") value = { repo: { enabled: true, required: true }, ticket: { enabled: false }, baseline: { enabled: true, default: "main" }, blockers: [], workflows, execution_playbooks: [], team_skills: [], business_modules: [{id:"orders", name:"订单管理", repositories, entries:[], knowledge:[], version:1}, {id:"payments", name:"支付管理", repositories:[repositories[2]], entries:[], knowledge:[], version:1}] };
  else if (path === "/technology-stacks") value = { stacks };
  else if (path === "/auth/collaboration-assignees") value = people;
  else if (path === "/product-versions") value = { versions: [] };
  else if (path === "/repositories/probe") value = { repositories: body.repositories.map((repository: string) => ({ repository, reachable: true, message: "可访问" })) };
  else if (path === "/repository-profiles/resolve") value = { repositories: body.repositories.map((repository:string, index:number) => ({ repository, profile: { technologies: index === 2 ? [] : [stacks[index % stacks.length].id] } })) };
  else if (path === "/repository-profiles" && init?.method === "PUT") value = body;
  else if (path === "/launch-knowledge-preview") value = { complete:true, degraded:false, scope:{ repositories:body.repos ?? [], technologies:[], business_module_ids:body.selected_business_module_ids, workflow_business_module_ids:[], workflow_team_skill_ids:[] }, business_knowledge:[], team_skills:[], selection_digest:"fixture", warnings:[], errors:[] };
  else if (path === "/tasks" && init?.method === "POST") { created = body; value = {id:"task-new", status:"waiting_for_human"}; }
  else return new Response("{}", { status:404 });
  return new Response(JSON.stringify(value), {headers:{"content-type":"application/json"}});
};
createRoot(document.getElementById("app")!).render(<LaunchWorkspace session={{username:"owner", display_name:"张岚", role:"developer"} as any} onCreated={() => {}} onClose={() => { closed++; }} onOpenKnowledgeAsset={() => {}} />);
const pause = (ms = 50) => new Promise(resolve => setTimeout(resolve,ms));
async function until(check:()=>unknown, message:string) { for(let n=0;n<100;n++){if(check()) return; await pause();} throw Error(message); }
const button = (text:string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find(item => (item.getAttribute("aria-label") || item.textContent?.trim()) === text);
const check = (value:unknown, message:string) => { if(!value) throw Error(message); };
const submit = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const popup = () => document.querySelector<HTMLElement>('[data-slot="popover-content"]');
async function fill(input:HTMLInputElement, value:string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,value);
  input.dispatchEvent(new Event("input",{bubbles:true})); await pause();
}
async function closePopup() {
  [...popup()!.querySelectorAll<HTMLButtonElement>('button')].find(item=>item.textContent?.trim()==="完成")!.click();
  await until(()=>!popup(),"弹层未关闭");
}
async function run() {
  await until(() => document.getElementById("launch-business-module"), "没有业务模块");
  const module = document.getElementById("launch-business-module") as HTMLSelectElement;
  module.value="orders"; module.dispatchEvent(new Event("change",{bubbles:true}));
  await until(() => document.body.textContent?.includes("order-service"), "绑定仓未显示");
  await until(() => document.body.textContent?.includes('1 个待选技术栈')
    && !document.body.textContent.includes('正在检查仓库地址')
    && !document.body.textContent.includes('核对中'), "仓库和知识检查未完成");
  if (preview) return {preview:true};
  const main=document.querySelector('main')!;
  const initialHeight=main.scrollHeight;
  check(initialHeight < 1200,`选模块后仍过长：${initialHeight}`);
  check(document.querySelectorAll('[aria-label="代码仓技术栈列表"] > li').length===8,"仓库未合并为单份清单");
  check(document.querySelector('[aria-label="代码仓技术栈列表"]')!.getBoundingClientRect().height<=241,"仓库列表无限增高");
  check(!document.querySelector('[aria-label="搜索参与人"]') && !document.querySelector('[aria-label="适用技术栈，可多选"]'),"可选清单仍默认展开");
  check(submit().disabled && document.body.textContent?.includes('1 个待选技术栈'),"未选技术栈被隐藏或可绕过");
  const technology=[...document.querySelectorAll<HTMLButtonElement>('button')].find(item=>item.getAttribute('aria-label')?.includes('payment-service 的技术栈'))!;
  technology.click(); await until(()=>popup(),"没有技术栈弹层");
  button('Java')!.click(); await until(()=>!submit().disabled,"选择未立即用于本单");
  button('Java')!.click(); await until(()=>submit().disabled,"清空技术栈后仍允许发起");
  button('Java')!.click(); await until(()=>!submit().disabled,"再次选择未恢复发起");
  await closePopup();
  check(document.activeElement===technology,"关闭后未返回仓库选择按钮");
  button('选择讨论参与人')!.click(); await until(()=>document.querySelector('[aria-label="搜索参与人"]'),"未打开参与人搜索");
  const search=document.querySelector<HTMLInputElement>('[aria-label="搜索参与人"]')!;
  await fill(search,'林晓');
  (popup()!.querySelector('[role="checkbox"]') as HTMLElement).click();
  await until(()=>document.querySelector('[aria-label="主任务讨论参与人"]')?.textContent?.includes('林晓'),"参与人未生效");
  await fill(search,'徐安');
  const unavailable=popup()!.querySelector('[role="checkbox"]')!;
  check(unavailable.getAttribute('aria-disabled')==='true' || unavailable.hasAttribute('disabled'),"未就绪参与人仍可邀请");
  search.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  await until(()=>!popup(),"Escape未关闭参与人弹层");
  check(closed===0,"Escape误关闭下单窗口");
  check(document.activeElement===button('选择讨论参与人'),"关闭参与人后焦点丢失");
  const supplement='https://codehub.example.test/commerce/shared-utils.git';
  button('补充代码仓')!.click(); await until(()=>document.querySelector('input[aria-label*="补充代码仓地址"]'),"没有补仓输入");
  await fill(document.querySelector<HTMLInputElement>('input[aria-label*="补充代码仓地址"]')!,supplement);
  await until(()=>!submit().disabled && document.querySelector('[aria-label="代码仓技术栈列表"]')?.textContent?.includes('shared-utils'),"补充仓未生效");
  await closePopup();
  check(!document.querySelector('input[aria-label*="补充代码仓地址"]'),"补充输入仍占据主表单");
  check(document.activeElement===button('补充代码仓'),"关闭补仓后焦点丢失");
  button('补充代码仓')!.click(); await until(()=>button('移除第 1 个补充代码仓'),"无法编辑补充仓");
  button('移除第 1 个补充代码仓')!.click(); await closePopup();
  await until(()=>document.querySelectorAll('[aria-label="代码仓技术栈列表"] > li').length===8,"移除仓后技术栈行残留");
  window.dispatchEvent(new Event('pagehide'));
  const draft=JSON.parse(localStorage.getItem(draftKey)!);
  check(draft.collaborators.includes('dev1') && draft.repositoryTechnologies.find((row:any)=>row.repository===repositories[2])?.technologies.includes('stack-1'),"选择未保留到草稿");
  await until(()=>!submit().disabled,"提交仍被阻塞"); submit().click();
  await until(()=>created,"没有提交");
  check(created.repos.length===8 && created.collaborators.includes('dev1') && created.business_module_id==='orders',"提交的仓库或讨论人不正确");
  check(document.documentElement.scrollWidth<=innerWidth,"页面横向溢出");
  return {compact:true, requiredVisible:true, selectionsPersisted:true, supplement:true, submitted:true, width:innerWidth};
}
run().then(result => document.getElementById("result")!.textContent=JSON.stringify(result))
  .catch(error=>document.getElementById("result")!.textContent=JSON.stringify({error:String(error)}))
  .finally(()=>{ if(!preview) void nativeFetch('/complete'); });
