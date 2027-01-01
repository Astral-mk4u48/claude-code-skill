import { SkillWorkbench } from "@/components/skill-workbench";
import { getDefaultPreset, SKILL_PRESETS } from "@/lib/presets";
import { compileSkillSpec } from "@/lib/skill-compiler";

export default function HomePage() {
  const defaultPreset = getDefaultPreset();
  const initialCompiled = compileSkillSpec(defaultPreset.spec);

  return (
    <SkillWorkbench
      presets={SKILL_PRESETS}
      initialPresetId={defaultPreset.id}
      initialSpec={defaultPreset.spec}
      initialCompiled={initialCompiled}
    />
  );
}
