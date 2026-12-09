import { useState } from "react";
import { Alert } from "@/components/Alert";
import { Button } from "@/components/ui/button";
import type { TaskSummary } from "./api";
import { EventTail } from "./TaskCard";
import { PrepushLiveLog, prepushActive } from "./PrepushLiveLog";

export function TaskJourney({ task, onTiming }: {
  task: TaskSummary; onTiming: () => void;
}) {
  const [showBuildOutput, setShowBuildOutput] = useState(false);
  const prepush = task.delivery?.prepush;
  return <section aria-label="执行日志">
    <EventTail key={task.id} taskId={task.id} defaultFilter="all" action={
      <Button type="button" variant="ghost" size="sm" className="ml-auto text-muted-foreground"
        onClick={onTiming}>耗时分析</Button>
    } />
    {(task.execution_plan_alerts ?? []).length > 0 && <Alert variant="warning" className="mt-3">
      {task.execution_plan_alerts?.map((line, index) => <p className="m-0" key={index}>{line}</p>)}
    </Alert>}
    {prepush && <details className="mt-3 text-sm" onToggle={event => setShowBuildOutput(event.currentTarget.open)}>
      <summary className="cursor-pointer">编译与测试输出</summary>
      {showBuildOutput && <PrepushLiveLog taskId={task.id}
        active={prepushActive(prepush.state, task.delivery?.prepush_runtime)}
        title={`编译与测试${prepush.round ? ` · 第 ${prepush.round} 轮` : ""}`} />}
    </details>}
  </section>;
}
