git filter-branch -f --msg-filter 'cat' --env-filter '
if [ "$GIT_AUTHOR_EMAIL" = "pepe.lisbon@gmail.com" ]; then
    export GIT_AUTHOR_EMAIL="25418720+pepelisbon@users.noreply.github.com"
fi
if [ "$GIT_COMMITTER_EMAIL" = "pepe.lisbon@gmail.com" ]; then
    export GIT_COMMITTER_EMAIL="25418720+pepelisbon@users.noreply.github.com"
fi
' -- --all