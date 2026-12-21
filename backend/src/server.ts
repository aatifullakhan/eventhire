import { app } from "./app";

const PORT = Number(process.env.PORT) || 4100;
app.listen(PORT, () => {
  console.log(`EventHire API listening on http://localhost:${PORT}`);
});
