import { FormField } from './FormField';

export function DateRangeFields({
  startDefault,
  endDefault,
  startError,
  endError,
}: {
  startDefault?: string;
  endDefault?: string;
  startError?: string;
  endError?: string;
}) {
  return (
    <>
      <FormField
        id="experience-start-date"
        label="Start date"
        error={startError}
      >
        <input
          id="experience-start-date"
          name="startDate"
          className="admin-input"
          type="date"
          required
          defaultValue={startDefault ?? ''}
        />
      </FormField>
      <FormField
        id="experience-end-date"
        label="End date"
        hint="Leave empty if this is your current role (present)."
        error={endError}
      >
        <input
          id="experience-end-date"
          name="endDate"
          className="admin-input"
          type="date"
          defaultValue={endDefault ?? ''}
        />
      </FormField>
    </>
  );
}
