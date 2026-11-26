# Secure Notes — Interview Task

A backend-focused secure note-taking and community API with a small functional browser client. Built with Express, MongoDB/Mongoose, JWT and bcryptjs.

## Run locally

1. Install Node.js 18.18+ and MongoDB.
2. In the project root, install packages:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`. Set a unique JWT secret (at least 32 characters), MongoDB URI and strong admin credentials.
4. Start MongoDB, then run:

   ```bash
   npm start
   ```

5. Visit `http://localhost:3000`.

The server creates the initial administrator only when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are configured and that email does not already exist. Public registration always assigns the `user` role. Never commit `.env`.

## Main API

All routes are prefixed with `/api`. Protected routes require `Authorization: Bearer <JWT>`.

| Method | Endpoint | Access |
|---|---|---|
| POST | `/auth/register` | Public; always creates user role |
| POST | `/auth/login` | Public |
| GET/PATCH | `/auth/me` | Authenticated |
| GET/POST | `/notes` | Authenticated; users see own notes, admins see all |
| GET/PATCH/DELETE | `/notes/:id` | Owner; admin can read any note |
| GET/POST | `/posts` | Authenticated; posts visible to all signed-in users |
| GET | `/posts/:id` | Authenticated |
| GET | `/posts/user/:userId` | Authenticated; aggregation with `$lookup` |
| PATCH/DELETE | `/posts/:id` | Post author |
| GET/POST | `/users` | Admin |
| GET/PATCH/DELETE | `/users/:id` | Admin |
| GET | `/users/by-interests` | Admin; grouped interests aggregation |
| GET | `/health` | Public |

Every list endpoint accepts `page` and `limit`; page defaults to 1 and limit defaults to 10 (maximum 50). The interest grouping endpoint also accepts `interest=<interest>`.

## Indexing strategy

Indexes are explicitly declared with `schema.index()` and are limited to the task's query patterns:

- `User.email` unique: normalized email lookup for login and uniqueness.
- `User.interests`: multikey index for the interest aggregation's initial `$match`.
- `Note { owner: 1, _id: -1 }`: owner-filtered note listing, newest-first sorting and user-note cleanup.
- `Post { author: 1, _id: -1 }`: `$lookup` by author, newest-first post ordering and author cleanup.
- MongoDB's built-in `_id` index handles direct ID reads and unfiltered newest-first lists.

## Aggregation requirements

### 1. Users grouped by interests

`GET /api/users/by-interests` calls `User.aggregate()` exactly once. The pipeline optionally matches an interest, unwinds interests, groups users by interest, sorts the groups, and facets a paginated result with its total group count.

### 2. Posts belonging to a user

`GET /api/posts/user/:userId` uses one `User.aggregate()` pipeline containing `$lookup` stages to retrieve that user's posts and calculate the total for pagination. The posts lookup uses the `Post.author` compound index.

## Project structure

```text
backend/src/
  app.js
  server.js
  middleware/auth.js
  models/{User,Note,Post}.js
  routes/{auth,notes,users,posts}.js
  utils/{pagination,validate}.js
frontend/
  index.html
  css/styles.css
  js/app.js
```

## Notes

- Passwords are stored as bcrypt hashes; the hash field is excluded from normal model queries.
- JWT verification restricts the accepted algorithm and reloads the user from MongoDB so role changes/deleted accounts take effect.
- Role checks are enforced by API middleware, not just by frontend navigation.
- The frontend is intentionally simple; the task prioritizes API behavior, indexing and aggregation.
