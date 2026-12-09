"""Structural quality execution facts independent of Agent return prose."""

from mae_flow_core.state_store import safe_read_json, update_json


EVIDENCE_UNRESOLVED = "unresolved"


def quality_execution_path(state_path):
    return str(state_path) + ".quality-executions"


def quality_input_snapshot(state, kind, step):
    task = (state.get("agent_tasks", {}) or {}).get(kind, {}) or {}
    config = state.get("config", {}) or {}
    return {
        "kind": kind,
        "step": step,
        "head": str(task.get("head", "")),
        "task_files": sorted(str(path) for path in task.get("task_files", [])),
        "execution_roots": sorted(
            str(path) for path in task.get("execution_roots", [])),
        "build": str(config.get("编译方式", "")),
        "ut": str(config.get("UT运行命令", "")),
    }


def _same_invocation(item, kind, invocation_id):
    return (isinstance(item, dict) and item.get("kind") == kind
            and item.get("invocation_id") == invocation_id)


def quality_execution_for_invocation(state_path, kind, invocation_id):
    data, error = safe_read_json(quality_execution_path(state_path))
    if error or not isinstance(data, dict):
        return {}
    return next((item for item in reversed(data.get("executions", []))
                 if _same_invocation(item, kind, invocation_id)), {})


def _supersedes(existing, incoming):
    """Keep a returned result or exhausted lookup across duplicate events."""
    if (existing.get("evidence_status") == EVIDENCE_UNRESOLVED
            or (existing.get("lifecycle") == "returned"
                and (existing.get("succeeded") or existing.get("command")))):
        return (incoming.get("evidence_status") != EVIDENCE_UNRESOLVED
                and bool(incoming.get("succeeded") or incoming.get("command")))
    return True


def record_quality_execution(
        state_path, kind, step, invocation_id, command, succeeded,
        input_snapshot, at, lifecycle="returned", details=None,
        evidence_status=""):
    record = {
        "kind": str(kind), "step": str(step),
        "invocation_id": str(invocation_id), "command": str(command or ""),
        "succeeded": bool(succeeded), "input_snapshot": dict(input_snapshot),
        "at": str(at), "lifecycle": str(lifecycle),
    }
    if details:
        record["details"] = dict(details)
    if evidence_status:
        record["evidence_status"] = evidence_status

    def same_invocation(item):
        return _same_invocation(item, record["kind"], record["invocation_id"])

    def mutate(data):
        records = data.setdefault("executions", [])
        if any(
                same_invocation(item) and not _supersedes(item, record)
                for item in records):
            return data
        records[:] = [
            item for item in records if not same_invocation(item)]
        records.append(record)
        if len(records) > 500:
            del records[:-500]
        return data

    update_json(
        quality_execution_path(state_path), mutate,
        default={"executions": []}, recover_corrupt=True)
    return record


def successful_quality_execution(state_path, kind, step, input_snapshot):
    data, error = safe_read_json(quality_execution_path(state_path))
    if error or not isinstance(data, dict):
        return None
    for item in reversed(data.get("executions", [])):
        if (item.get("kind") == kind and item.get("step") == step
                and item.get("succeeded") is True
                and item.get("lifecycle") == "returned"
                and item.get("input_snapshot") == input_snapshot):
            return dict(item)
    return None


def ut_artifact_receipts(state_path, step, input_snapshot=None):
    """Return task-bound UT-writing receipts, irrespective of run location."""
    data, error = safe_read_json(quality_execution_path(state_path))
    if error or not isinstance(data, dict):
        return ()
    found = []
    for item in data.get("executions", []):
        if (not isinstance(item, dict)
                or item.get("kind") != "UT"
                or item.get("step") != step
                or item.get("lifecycle") != "returned"):
            continue
        if (input_snapshot is not None
                and item.get("input_snapshot") != input_snapshot):
            continue
        receipt = (item.get("details") or {}).get("ut_artifact")
        if isinstance(receipt, dict):
            found.append(dict(receipt))
    return tuple(found)


def invalidate_quality_executions(state_path, kind, step):
    """A newly issued task requires a new real execution, without hashes."""
    def mutate(data):
        records = data.setdefault("executions", [])
        records[:] = [
            item for item in records
            if not (item.get("kind") == kind and item.get("step") == step)
        ]
        return data

    update_json(
        quality_execution_path(state_path), mutate,
        default={"executions": []}, recover_corrupt=True)
