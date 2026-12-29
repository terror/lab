import { ModelPicker } from '@/components/composer/model-picker';
import { AllowedModels } from '@/components/settings/allowed-models';
import { ImageModel } from '@/components/settings/image-model';
import { People } from '@/components/settings/people';
import { SettingRow } from '@/components/settings/setting-row';
import { PageHeader } from '@/components/ui/page';
import { modelsQueryOptions, useSetDefaultModel } from '@/lib/data/models';
import { useQuery } from '@tanstack/react-query';

export function Workspace() {
  const models = useQuery(modelsQueryOptions);
  const save = useSetDefaultModel();

  return (
    <>
      <PageHeader
        description='Who can use Lab, what they’ve spent this month, and the models they can use. Everyone’s chats stay private.'
        title='Workspace'
      />
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={
            <ModelPicker
              onChange={(model) => save.mutate(model)}
              side='bottom'
              value={
                save.isPending
                  ? save.variables
                  : (models.data?.default ?? undefined)
              }
            />
          }
          description='For anyone who hasn’t picked their own.'
          label='Default model'
        />
        <AllowedModels />
        <ImageModel />
      </ul>
      <People />
    </>
  );
}
