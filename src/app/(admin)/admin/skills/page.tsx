import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { ReorderButtons } from '../../../../components/admin/ReorderButtons';
import { listSkillsAdmin } from '../../../../services/skills';
import { deleteSkillAction, reorderSkillAction } from '../actions/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Skills' };

export default async function AdminSkillsPage() {
  await requireAdminOrRedirect();
  const skills = listSkillsAdmin();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Skills</h1>
        <Link href="/admin/skills/new" className="admin-btn admin-btn--primary">
          New skill
        </Link>
      </div>
      <section className="admin-card" aria-labelledby="skills-list-heading">
        <h2 id="skills-list-heading">All skills</h2>
        {skills.length === 0 ? (
          <p className="admin-muted">No skills yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Name</th>
                  <th scope="col">Label (DA)</th>
                  <th scope="col">Published</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {skills.map((skill, index) => (
                  <tr key={skill.id} data-testid="skill-row">
                    <td data-label="Order">{index + 1}</td>
                    <td data-label="Name">{skill.name}</td>
                    <td data-label="Label (DA)">
                      {skill.translations.da ?? '-'}
                    </td>
                    <td data-label="Published">
                      {skill.published ? 'Published' : 'Draft'}
                    </td>
                    <td data-label="Actions">
                      <div className="admin-row-actions">
                        <ReorderButtons
                          action={reorderSkillAction}
                          id={skill.id}
                          name={skill.name}
                          canMoveUp={index > 0}
                          canMoveDown={index < skills.length - 1}
                        />
                        <Link
                          href={`/admin/skills/${skill.id}`}
                          className="admin-btn"
                          aria-label={`Edit ${skill.name}`}
                        >
                          Edit
                        </Link>
                        <DeleteButton
                          action={deleteSkillAction}
                          id={skill.id}
                          name={skill.name}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
