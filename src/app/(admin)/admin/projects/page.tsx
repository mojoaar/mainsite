import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { ReorderButtons } from '../../../../components/admin/ReorderButtons';
import { safeHttpUrl } from '../../../../lib/links';
import { listProjectsAdmin } from '../../../../services/projects';
import { deleteProjectAction, reorderProjectAction } from '../actions/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Projects' };

export default async function AdminProjectsPage() {
  await requireAdminOrRedirect();
  const projects = listProjectsAdmin();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Projects</h1>
        <Link
          href="/admin/projects/new"
          className="admin-btn admin-btn--primary"
        >
          New project
        </Link>
      </div>
      <section className="admin-card" aria-labelledby="projects-list-heading">
        <h2 id="projects-list-heading">All projects</h2>
        {projects.length === 0 ? (
          <p className="admin-muted">No projects yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Name</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Visibility</th>
                  <th scope="col">Published</th>
                  <th scope="col">Link</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project, index) => {
                  const href =
                    project.visibility === 'public'
                      ? (safeHttpUrl(project.url) ??
                        safeHttpUrl(project.repoUrl))
                      : null;
                  return (
                    <tr key={project.id} data-testid="project-row">
                      <td>{index + 1}</td>
                      <td>{project.name}</td>
                      <td>
                        <code>{project.slug}</code>
                      </td>
                      <td>
                        {project.visibility === 'private'
                          ? 'Private'
                          : 'Public'}
                      </td>
                      <td>{project.published ? 'Published' : 'Draft'}</td>
                      <td>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {href}
                          </a>
                        ) : project.visibility === 'private' ? (
                          'No link'
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <ReorderButtons
                            action={reorderProjectAction}
                            id={project.id}
                            name={project.name}
                            canMoveUp={index > 0}
                            canMoveDown={index < projects.length - 1}
                          />
                          <Link
                            href={`/admin/projects/${project.id}`}
                            className="admin-btn"
                            aria-label={`Edit ${project.name}`}
                          >
                            Edit
                          </Link>
                          <DeleteButton
                            action={deleteProjectAction}
                            id={project.id}
                            name={project.name}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
